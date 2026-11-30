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
  fury: { icon: "sword", description: "Aumenta seu ataque físico enquanto estiver equipada." },
  commander: { icon: "shield", description: "Aumenta a defesa física da equipe, incluindo a sua, enquanto você estiver de pé." },
  "unbreakable-fortress": { icon: "shield", description: "Reduz temporariamente o dano que você recebe." },
  "berserker-rage": { icon: "dualArrow", description: "Aumenta temporariamente seu ataque físico e a velocidade dos ataques básicos." },
  "devastating-charge": { icon: "sword", description: "Causa dano físico aos inimigos vivos e interrompe as conjurações em curso." },

  "precise-shot": { icon: "target", description: "Dispara uma flecha que ignora parte da chance de evasão do alvo." },
  "piercing-arrow": { icon: "arrow", description: "Dispara uma flecha que atravessa parte da defesa física do alvo." },
  "double-shot": { icon: "dualArrow", description: "Dispara duas flechas contra o mesmo alvo. Cada flecha tem sua própria chance de acertar." },
  "snaring-trap": { icon: "target", description: "Arma uma armadilha que reduz temporariamente a velocidade dos ataques básicos do alvo." },
  "expert-marksman": { icon: "target", description: "Aumenta a chance de acerto crítico enquanto estiver equipada." },
  cadence: { icon: "dualArrow", description: "Aumenta a velocidade dos ataques básicos enquanto estiver equipada." },
  survivor: { icon: "shield", description: "Reduz o dano recebido quando sua vida está abaixo de 40%." },
  "ruin-arrow": { icon: "arrow", description: "Dispara uma flecha que causa dano físico elevado a um inimigo." },
  "relentless-barrage": { icon: "dualArrow", description: "Aumenta temporariamente a velocidade dos ataques básicos." },
  "trap-field": { icon: "target", description: "Causa dano físico periódico a todos os inimigos e reduz a velocidade de seus ataques básicos." },

  fireball: { icon: "flame", tone: "text-ember", description: "Lança uma bola de fogo que causa dano mágico e queima o alvo ao longo do tempo." },
  "ice-lance": { icon: "arrow", tone: "text-lapis", description: "Causa dano mágico e reduz temporariamente a velocidade dos ataques básicos do alvo." },
  "ice-prison": { icon: "frost", tone: "text-lapis", description: "Congela um inimigo e o impede de agir por um breve período." },
  "arcane-barrier": { icon: "shield", tone: "text-lapis", description: "Cria uma barreira temporária que absorve parte do dano que você receberia." },
  combustion: { icon: "flame", tone: "text-ember", description: "Aumenta o dano periódico das queimaduras de Bola de Fogo e Meteoro." },
  "ice-armor": { icon: "frost", tone: "text-lapis", description: "Aumenta sua defesa física enquanto estiver equipada." },
  "arcane-flow": { icon: "spark", tone: "text-lapis", description: "Aumenta sua regeneração de mana em combate." },
  meteor: { icon: "flame", tone: "text-ember", description: "Atinge todos os inimigos com dano mágico e aplica queimadura." },
  blizzard: { icon: "frost", tone: "text-lapis", description: "Congela brevemente todos os inimigos e causa dano mágico ao longo do tempo." },
  "arcane-overload": { icon: "spark", tone: "text-lapis", description: "Aumenta temporariamente seu ataque mágico." },

  "sneak-attack": { icon: "dagger", description: "Causa dano físico e prioriza inimigos posicionados na retaguarda." },
  "poisoned-blade": { icon: "poison", tone: "text-moss", description: "Envenena um inimigo, causando dano físico ao longo do tempo. O veneno acumula até duas vezes." },
  "smoke-bomb": { icon: "smoke", description: "Cria uma cortina de fumaça que aumenta temporariamente sua chance de evasão." },
  "weakening-toxin": { icon: "poison", tone: "text-moss", description: "Reduz temporariamente a cura recebida pelo alvo em combate." },
  "deadly-blade": { icon: "dagger", description: "Aumenta a chance de acerto crítico enquanto estiver equipada." },
  toxicology: { icon: "poison", tone: "text-moss", description: "Aumenta o dano periódico dos venenos de Lâmina Envenenada e Epidemia." },
  "survival-instinct": { icon: "shield", description: "Reduz o dano recebido quando sua vida está abaixo de 35%." },
  "blade-dance": { icon: "dagger", description: "Desfere três golpes físicos contra o mesmo alvo, com acertos independentes." },
  epidemic: { icon: "poison", tone: "text-moss", description: "Envenena todos os inimigos, causando dano físico ao longo do tempo." },
  "shadow-veil": { icon: "smoke", description: "Aumenta temporariamente sua chance de evasão." },

  heal: { icon: "plus", tone: "text-moss", description: "Restaura a vida do membro da equipe com a menor porcentagem de vida, incluindo você." },
  "holy-judgment": { icon: "spark", description: "Atinge um inimigo com luz sagrada, causando dano mágico." },
  "divine-flame": { icon: "flame", description: "Envolve um inimigo em chamas sagradas que causam dano mágico ao longo do tempo." },
  cleanse: { icon: "spark", tone: "text-moss", description: "Remove efeitos nocivos de um membro da equipe afetado, incluindo você." },
  "steadfast-faith": { icon: "plus", tone: "text-moss", description: "Aumenta seu poder de cura enquanto estiver equipada." },
  conviction: { icon: "spark", description: "Aumenta o dano sagrado de Julgamento Sagrado, Chama Divina e Ira Celestial." },
  harmony: { icon: "spark", tone: "text-lapis", description: "Aumenta a regeneração de mana da equipe em combate, incluindo a sua, enquanto você estiver de pé." },
  "divine-miracle": { icon: "plus", tone: "text-moss", description: "Restaura a vida de todos os membros vivos da equipe, incluindo você." },
  "celestial-wrath": { icon: "spark", description: "Atinge todos os inimigos com luz sagrada, causando dano mágico." },
  consecration: { icon: "sword", description: "Aumenta temporariamente o ataque físico e mágico dos membros vivos da equipe, incluindo você." },

  "holy-shield": { icon: "shield", description: "Protege com uma barreira o membro da equipe com a menor porcentagem de vida, incluindo você." },
  "righteous-strike": { icon: "mace", description: "Atinge um inimigo com um golpe que causa dano físico." },
  "divine-hammer": { icon: "mace", tone: "text-lapis", description: "Ataca com um martelo divino que causa dano mágico e atordoa o alvo." },
  purify: { icon: "spark", tone: "text-moss", description: "Remove efeitos nocivos de um membro da equipe afetado, incluindo você." },
  "protective-aura": { icon: "shield", tone: "text-lapis", description: "Aumenta a defesa mágica da equipe, incluindo a sua, enquanto você estiver de pé." },
  crusader: { icon: "mace", description: "Aumenta seu ataque físico enquanto estiver equipada." },
  purity: { icon: "shield", tone: "text-moss", description: "Reduz o dano periódico recebido pela equipe, incluindo você, enquanto você estiver de pé." },
  "holy-bastion": { icon: "shield", description: "Cria uma barreira para cada membro vivo da equipe, incluindo você." },
  "final-judgment": { icon: "mace", description: "Atinge o mesmo inimigo com um golpe físico e um impacto de magia sagrada." },
  redemption: { icon: "spark", tone: "text-moss", description: "Remove efeitos nocivos dos membros vivos da equipe, incluindo você, e reduz temporariamente a duração de novos controles." },
};
