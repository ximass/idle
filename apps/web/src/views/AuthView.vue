<script setup lang="ts">
import { loginRequest, passwordLength, registerRequest, usernameLength } from "@medieval-rpg/contracts";
import { computed, ref, useId } from "vue";
import { useRouter } from "vue-router";
import { describeError } from "../api/client";
import PixelIcon from "../components/PixelIcon.vue";
import { useSessionStore } from "../stores/session";

type Mode = "login" | "register";

const session = useSessionStore();
const router = useRouter();

const mode = ref<Mode>("login");
const email = ref("");
const username = ref("");
const password = ref("");
const showPassword = ref(false);
const submitted = ref(false);
const pending = ref(false);
const failure = ref<string | null>(null);
const emailId = useId();
const usernameId = useId();
const usernameHelpId = useId();
const passwordId = useId();
const passwordHelpId = useId();

const schema = computed(() => (mode.value === "login" ? loginRequest : registerRequest));
const issues = computed(() => {
  const input = mode.value === "login"
    ? { email: email.value, password: password.value }
    : { email: email.value, password: password.value, username: username.value };
  const result = schema.value.safeParse(input);
  const paths = new Set(result.success ? [] : result.error.issues.map((issue) => String(issue.path[0])));
  return { email: paths.has("email"), password: paths.has("password"), username: paths.has("username") };
});
const usernameHelp = `De ${usernameLength.min} a ${usernameLength.max} caracteres: letras, números e _. É público e não pode ser alterado depois.`;
const passwordHelp = computed(() => {
  if (mode.value === "login") return issues.value.password && submitted.value ? "Informe sua senha." : null;
  return `De ${passwordLength.min} a ${passwordLength.max} caracteres. Uma frase longa é mais fácil de lembrar.`;
});

function switchMode(next: Mode): void {
  mode.value = next;
  submitted.value = false;
  failure.value = null;
}

async function submit(): Promise<void> {
  submitted.value = true;
  failure.value = null;
  if (issues.value.email || issues.value.password || issues.value.username) return;
  pending.value = true;
  try {
    const credentials = { email: email.value, password: password.value };
    if (mode.value === "login") await session.login(credentials);
    else await session.register({ ...credentials, username: username.value });
    password.value = "";
    await router.replace({ name: "home" });
  } catch (error) {
    failure.value = describeError(error);
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <main class="auth grid min-h-dvh px-4 py-10 md:place-items-center">
    <div class="mx-auto w-full max-w-[26rem]">
      <div class="text-gold">
        <PixelIcon name="sword" :size="48" />
      </div>
      <h1 class="mt-4 text-[2.75rem] leading-none md:text-[3.5rem]">RPG Idle Medieval</h1>
      <p class="mt-3 max-w-[34ch] text-lg text-ash">
        Monte uma equipe de até três heróis. Eles lutam e evoluem enquanto você está fora.
      </p>

      <section class="pixel-frame mt-8 p-5 md:p-6" aria-labelledby="auth-title">
        <h2 id="auth-title" class="sr-only">{{ mode === "login" ? "Entrar" : "Criar conta" }}</h2>
        <div role="tablist" aria-label="Acesso" class="modes grid grid-cols-2">
          <button
            type="button"
            role="tab"
            class="mode"
            :aria-selected="mode === 'login'"
            @click="switchMode('login')"
          >
            Entrar
          </button>
          <button
            type="button"
            role="tab"
            class="mode"
            :aria-selected="mode === 'register'"
            @click="switchMode('register')"
          >
            Criar conta
          </button>
        </div>

        <p v-if="session.notice" role="status" class="mt-5 text-parchment">{{ session.notice }}</p>

        <form class="mt-5 grid gap-4" novalidate @submit.prevent="submit">
          <div>
            <label :for="emailId" class="mb-1.5 block font-bold">E-mail</label>
            <input
              :id="emailId"
              v-model="email"
              class="field"
              type="email"
              inputmode="email"
              autocomplete="email"
              autocapitalize="off"
              spellcheck="false"
              :aria-invalid="submitted && issues.email"
            >
            <p v-if="submitted && issues.email" class="mt-1 text-sm text-ember">Informe um e-mail válido.</p>
          </div>

          <div v-if="mode === 'register'">
            <label :for="usernameId" class="mb-1.5 block font-bold">Nome de usuário</label>
            <input
              :id="usernameId"
              v-model="username"
              class="field"
              type="text"
              autocomplete="username"
              autocapitalize="off"
              spellcheck="false"
              :aria-invalid="submitted && issues.username"
              :aria-describedby="usernameHelpId"
            >
            <p
              :id="usernameHelpId"
              class="mt-1 text-sm"
              :class="submitted && issues.username ? 'text-ember' : 'text-ash'"
            >
              {{ usernameHelp }}
            </p>
          </div>

          <div>
            <div class="mb-1.5 flex items-baseline justify-between gap-3">
              <label :for="passwordId" class="font-bold">Senha</label>
              <button
                type="button"
                class="text-sm text-ash underline decoration-iron-strong underline-offset-4 hover:text-bone"
                :aria-pressed="showPassword"
                @click="showPassword = !showPassword"
              >
                {{ showPassword ? "Ocultar" : "Mostrar" }}
              </button>
            </div>
            <input
              :id="passwordId"
              v-model="password"
              class="field"
              :type="showPassword ? 'text' : 'password'"
              :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
              :aria-invalid="submitted && issues.password"
              :aria-describedby="passwordHelp ? passwordHelpId : undefined"
            >
            <p
              v-if="passwordHelp"
              :id="passwordHelpId"
              class="mt-1 text-sm"
              :class="submitted && issues.password ? 'text-ember' : 'text-ash'"
            >
              {{ passwordHelp }}
            </p>
          </div>

          <p v-if="failure" role="alert" class="text-ember">{{ failure }}</p>

          <button type="submit" class="btn btn-primary pixel-frame mt-1 w-full" :disabled="pending">
            <template v-if="pending">{{ mode === "login" ? "Entrando…" : "Criando conta…" }}</template>
            <template v-else>{{ mode === "login" ? "Entrar" : "Criar conta" }}</template>
          </button>
        </form>
      </section>
    </div>
  </main>
</template>

<style scoped>
.modes {
  border-bottom: 1px solid var(--color-iron);
}

.mode {
  min-height: 2.75rem;
  margin-bottom: -1px;
  border-bottom: 3px solid transparent;
  color: var(--color-ash);
  font-weight: 700;
}

.mode[aria-selected="true"] {
  border-bottom-color: var(--color-gold);
  color: var(--color-parchment);
}

.mode:hover {
  color: var(--color-bone);
}
</style>
