import { randomBytes, randomUUID } from "node:crypto";
import {
  account, apiError, character, characterDetail, characterList, inventory, questClaimResult, questList, session,
} from "@medieval-rpg/contracts";
import { afterAll, beforeAll, expect, test } from "vitest";
import { loginCredentials, uniqueUsername } from "./username.js";
import { createApp } from "../src/app.js";
import { DatabaseService } from "../src/db/database.service.js";
import { applyAssetChanges } from "../src/economy/asset-changes.js";
import { migrateTestDatabase, testDatabaseUrl } from "./postgres.js";

const databaseUrl = testDatabaseUrl();
let app: Awaited<ReturnType<typeof createApp>> | undefined;

function uuidv7(): string {
  const bytes = randomBytes(16);
  bytes.writeUIntBE(Date.now(), 0, 6);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function api() {
  if (app === undefined) throw new Error("API de teste indisponível.");
  return app;
}

beforeAll(async () => {
  await migrateTestDatabase(databaseUrl);
  app = await createApp(databaseUrl);
  await app.init();
}, 10_000);

afterAll(async () => {
  await app?.close();
});

// O frontend valida cada resposta com estes schemas; uma divergência aparece aqui antes da interface.
test("as respostas usadas pela interface seguem os contratos públicos", async () => {
  const credentials = { email: `${randomUUID()}@example.test`, username: uniqueUsername(), password: randomBytes(18).toString("base64url") };
  const registered = await api().inject({ method: "POST", url: "/auth/register", payload: credentials });
  expect(registered.statusCode).toBe(201);
  const { id: accountId } = account.parse(registered.json());

  const login = await api().inject({ method: "POST", url: "/auth/login", payload: loginCredentials(credentials) });
  expect(login.statusCode).toBe(200);
  const headers = { authorization: `Bearer ${session.parse(login.json()).accessToken}` };
  expect(account.parse((await api().inject({ method: "GET", url: "/auth/me", headers })).json()).id).toBe(accountId);

  const created = await api().inject({
    method: "POST", url: "/characters", headers, payload: { name: "Contrato", classId: "warrior", slot: 1 },
  });
  expect(created.statusCode).toBe(201);
  const { id } = characterDetail.parse(created.json());
  expect(characterList.parse((await api().inject({ method: "GET", url: "/characters", headers })).json())).toHaveLength(1);
  characterDetail.parse((await api().inject({ method: "GET", url: `/characters/${id}`, headers })).json());
  const allocated = await api().inject({
    method: "PUT", url: `/characters/${id}/attributes`, headers,
    payload: { strength: 0, intelligence: 0, vitality: 0, agility: 0, spirit: 0 },
  });
  character.parse(allocated.json());

  await api().get(DatabaseService).db.transaction((tx) => applyAssetChanges(tx, accountId, {
    operationKey: uuidv7(), reason: "test-reward", gold: 25n,
    stacks: [{ itemId: "training-material", quantity: 2n }], equipmentGrants: ["training-sword", "training-boots"],
  }));
  const stock = inventory.parse((await api().inject({ method: "GET", url: "/inventory", headers })).json());
  const weapon = stock.equipment.find((item) => item.definitionId === "training-sword");
  // Catálogo atual (D-314): a arma inicial tem ataque base 3, que o aprimoramento amplia.
  expect(weapon).toMatchObject({ slot: "main-hand", classes: ["warrior"], minimumLevel: 1, enhancementLevel: 0, modifiers: [{ kind: "flat", stat: "physicalAttack", amount: 3 }] });
  expect(stock.equipment.find((item) => item.definitionId === "training-boots")).toMatchObject({ slot: "feet", minimumLevel: 2 });

  const equipped = await api().inject({
    method: "PUT", url: `/characters/${id}/equipment/main-hand`,
    headers: { ...headers, "idempotency-key": randomUUID() }, payload: { equipmentId: weapon?.id },
  });
  expect(equipped.statusCode).toBe(204);
  const after = inventory.parse((await api().inject({ method: "GET", url: "/inventory", headers })).json());
  expect(after.equipment.find((item) => item.id === weapon?.id)?.equipped).toEqual({ characterId: id, slot: "main-hand" });

  const questState = questList.parse((await api().inject({ method: "GET", url: "/quests", headers })).json());
  expect(questState.quests[0]).toMatchObject({ id: "recruit-first-hero", state: "claimable" });
  const claimed = await api().inject({ method: "POST", url: "/quests/recruit-first-hero/claim", headers: { ...headers, "idempotency-key": randomUUID() } });
  expect(claimed.statusCode).toBe(200);
  expect(questClaimResult.parse(claimed.json()).reward.gold).toBe("50");

  const conflict = await api().inject({
    method: "POST", url: "/characters", headers, payload: { name: "Repetido", classId: "warrior", slot: 2 },
  });
  expect(conflict.statusCode).toBe(409);
  expect(apiError.parse(conflict.json()).message).toBe("Slot ou classe já ocupado.");
});
