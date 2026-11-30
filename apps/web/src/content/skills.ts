import type { IconName } from "../components/icons";

interface SkillPresentation {
  readonly icon: IconName;
  readonly tone?: "text-ember" | "text-lapis" | "text-moss";
  readonly description: string;
}

/** Textos de interface para as habilidades executáveis da Alpha, por ID de conteúdo. */
export const skillPresentation: Readonly<Partial<Record<string, SkillPresentation>>> = {
  challenge: { icon: "target", description: "Provoca um inimigo e faz com que ele priorize você como alvo por um breve período." },
  "iron-skin": { icon: "chest", description: "Aumenta sua defesa física enquanto estiver equipada." },
  "brutal-strike": { icon: "sword", description: "Desfere um golpe forte que causa dano físico a um inimigo." },
  "guard-break": { icon: "crackedShield", description: "Reduz temporariamente a defesa física de um inimigo." },
  whirlwind: { icon: "vortex", description: "Executa um golpe giratório que causa dano físico a todos os inimigos." },

  "precise-shot": { icon: "target", description: "Dispara uma flecha que ignora parte da chance de evasão do alvo." },
  "piercing-arrow": { icon: "arrow", description: "Dispara uma flecha que atravessa parte da defesa física do alvo." },
  "double-shot": { icon: "dualArrow", description: "Dispara duas flechas contra o mesmo alvo. Cada flecha tem sua própria chance de acertar." },

  fireball: { icon: "flame", tone: "text-ember", description: "Lança uma bola de fogo que causa dano mágico e queima o alvo ao longo do tempo." },
  "ice-lance": { icon: "arrow", tone: "text-lapis", description: "Causa dano mágico e reduz temporariamente a velocidade dos ataques básicos do alvo." },
  "ice-prison": { icon: "frost", tone: "text-lapis", description: "Congela um inimigo e o impede de agir por um breve período." },
  "arcane-barrier": { icon: "shield", tone: "text-lapis", description: "Cria uma barreira temporária que absorve parte do dano que você receberia." },

  "sneak-attack": { icon: "dagger", description: "Causa dano físico e prioriza inimigos posicionados na retaguarda." },
  "poisoned-blade": { icon: "poison", tone: "text-moss", description: "Envenena um inimigo, causando dano físico ao longo do tempo. O veneno acumula até duas vezes." },
  "smoke-bomb": { icon: "smoke", description: "Cria uma cortina de fumaça que aumenta temporariamente sua chance de evasão." },

  heal: { icon: "plus", tone: "text-moss", description: "Restaura a vida do membro da equipe com a menor porcentagem de vida, incluindo você." },
  "holy-judgment": { icon: "spark", description: "Atinge um inimigo com luz sagrada, causando dano mágico." },
  "divine-flame": { icon: "flame", description: "Envolve um inimigo em chamas sagradas que causam dano mágico ao longo do tempo." },
  cleanse: { icon: "spark", tone: "text-moss", description: "Remove efeitos nocivos de um membro da equipe afetado, incluindo você." },

  "holy-shield": { icon: "shield", description: "Protege com uma barreira o membro da equipe com a menor porcentagem de vida, incluindo você." },
  "righteous-strike": { icon: "mace", description: "Atinge um inimigo com um golpe que causa dano físico." },
  "divine-hammer": { icon: "mace", tone: "text-lapis", description: "Ataca com um martelo divino que causa dano mágico e atordoa o alvo." },
};
