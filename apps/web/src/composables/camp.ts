import { computed } from "vue";
import { activityPlace, activityRoute, battlefieldHash, isProfessionActivity } from "../activity";
import campBackground from "../assets/combat/battlefield-hollow-oak-clearing.png";
import { battlefieldFor, battlefieldTextures } from "../replay/sprites";
import { useActivitiesStore } from "../stores/activities";
import { useRosterStore } from "../stores/roster";

export { campBackground };

/** Estado do Acampamento derivado do elenco e das atividades confirmadas; compartilhado pela cena e pelo painel de comando. */
export function useCamp() {
  const activities = useActivitiesStore();
  const roster = useRosterStore();

  const members = computed(() => (roster.characters ?? []).map((character) => ({
    character,
    activity: activities.byCharacter.get(character.id),
  })));
  const away = computed(() => members.value.filter(({ activity }) => activity?.finishedAt === null));
  const free = computed(() => members.value.length - away.value.length);
  const focus = computed(() => away.value.find(({ activity }) => activity?.party !== undefined)
    ?? away.value.find(({ activity }) => !isProfessionActivity(activity)));
  const foreground = computed(() => {
    const activity = focus.value?.activity;
    return activity
      ? away.value.filter((member) => member.activity?.id === activity.id)
      : members.value.filter((member) => member.activity?.finishedAt !== null);
  });
  const latest = computed(() => members.value
    .filter(({ activity }) => Boolean(activity?.finishedAt))
    .sort((a, b) => (b.activity?.finishedAt ?? "").localeCompare(a.activity?.finishedAt ?? ""))[0]);
  const limitReached = computed(() => members.value.filter(({ activity }) =>
    activity?.endReason === "offline-limit" || activity?.endReason === "time-limit").length);
  const finishedProfession = computed(() => members.value.find(({ activity }) =>
    activity?.finishedAt && isProfessionActivity(activity)));
  const battle = computed(() => {
    const member = focus.value;
    return member?.activity
      ? { ...activityRoute(member.activity, member.character.id), hash: battlefieldHash }
      : null;
  });
  const background = computed(() => focus.value?.activity
    ? battlefieldTextures[battlefieldFor(focus.value.activity.locationId)]
    : campBackground);
  const sceneTitle = computed(() => focus.value?.activity ? activityPlace(focus.value.activity) : "À beira da fogueira");

  return { members, away, free, focus, foreground, latest, limitReached, finishedProfession, battle, background, sceneTitle };
}
