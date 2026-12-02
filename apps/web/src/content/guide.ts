import type { IconName } from "../components/icons";

interface GuideTopic {
  readonly id: string;
  readonly title: string;
  readonly icon: IconName;
  readonly paragraphs: readonly string[];
  readonly keywords?: string;
  readonly link?: {
    readonly name: "home" | "team" | "expeditions" | "inventory" | "arena";
    readonly label: string;
  };
}

export const guideTopics: readonly GuideTopic[] = [
  {
    id: "primeiros-passos",
    title: "Primeiros passos",
    icon: "keep",
    paragraphs: [
      "Recrute um personagem em Equipe, depois abra Expedições e escolha Campos Verdes no mapa. O personagem já começa com a arma inicial da classe equipada.",
      "A tela Início mostra o que a equipe está fazendo e sugere o próximo passo. Use o tutorial para aprender a distribuir pontos, preparar suas habilidades, entrar na dungeon e treinar na arena.",
    ],
    link: { name: "home", label: "Abrir Início" },
  },
  {
    id: "equipe-e-classes",
    title: "Equipe e classes",
    icon: "party",
    paragraphs: [
      "Você pode manter até três personagens ativos, cada um de uma classe diferente. As classes disponíveis são Guerreiro, Arqueiro, Mago, Ladino, Clérigo e Paladino.",
      "Abra a ficha de um personagem em Equipe para ver atributos, equipamento e habilidades. Você pode dispensá-lo para liberar a vaga e a classe. Ele perde o nível e a experiência acumulados, e os equipamentos voltam ao inventário da conta.",
    ],
    keywords: "recrutamento ficha personagem",
    link: { name: "team", label: "Abrir Equipe" },
  },
  {
    id: "atributos-e-progressao",
    title: "Atributos e progressão",
    icon: "spark",
    paragraphs: [
      "Cada nível distribui cinco pontos automaticamente conforme a classe e dá dois pontos livres. Na aba Atributos da ficha, distribua seus pontos entre Força, Destreza, Inteligência, Vitalidade e Espírito e confirme a alteração.",
      "Você pode pagar ouro para redefinir a distribuição e recuperar os pontos livres investidos. A tela mostra o preço antes da confirmação. Aplicar ou redefinir pontos encerra a atividade PvE em andamento do personagem.",
    ],
    keywords: "subir de nível status stats reset respec xp",
  },
  {
    id: "habilidades-e-builds",
    title: "Habilidades e builds",
    icon: "book",
    paragraphs: [
      "Na aba Habilidades da ficha, gaste pontos para aprender e aprimorar as habilidades da classe até o rank 5. Cada novo nível dá um ponto de habilidade. Confira os requisitos de nível e de família de arma antes de montar a build.",
      "O cartão de cada habilidade indica seu tipo: Ativa em vermelho, Passiva em azul e Suprema em dourado.",
      "Cada personagem tem configurações separadas para PvE e PvP. Cada uma comporta três habilidades ativas, duas passivas e uma suprema. Na ordem que você definir, o personagem usa a primeira ação disponível cuja condição seja atendida. O ataque básico preenche os intervalos.",
      "Redefinir habilidades custa ouro, devolve os pontos gastos e limpa as duas configurações de combate. Mudanças que afetam a build PvE encerram a atividade em andamento.",
    ],
    keywords: "especialização estratégia prioridade condição recarga mana reset respec",
  },
  {
    id: "expedicoes",
    title: "Expedições",
    icon: "sword",
    paragraphs: [
      "Cada expedição é solo e rende XP de combate, ouro e itens. Em Expedições, escolha Campos Verdes no mapa ou inicie a atividade pelo personagem. Abra a localidade para consultar inimigos, recompensas e chances de obtenção de itens.",
      "No resultado da expedição, selecione um item obtido para ver os detalhes e a quantidade recebida. A lista mostra a raridade de cada equipamento. Equipamentos de raridades diferentes aparecem em entradas separadas.",
      "Você pode reservar poções antes de partir. O personagem usa a reserva automaticamente durante a atividade conforme a necessidade. As poções reservadas e não usadas voltam ao inventário quando a atividade termina.",
      "A expedição pode continuar enquanto a conta está conectada e por até 12 horas por ausência. Uma derrota encerra a atividade, preservando o progresso e as recompensas já obtidas. Ao terminar, reinicie manualmente, pelo personagem ou pela renovação em grupo. Cada personagem só pode ter uma atividade PvE em andamento.",
    ],
    keywords: "expedição offline desconectado loot drop farm pve consumíveis",
    link: { name: "expeditions", label: "Abrir Expedições" },
  },
  {
    id: "dungeons",
    title: "Dungeons",
    icon: "keep",
    paragraphs: [
      "O Covil das Presas é uma dungeon Normal para três personagens livres, cada um a partir do nível 6. Em Expedições, abra o Covil no mapa ou selecione Entrar na dungeon. No painel do Covil, arraste pela alça ou selecione duas posições para trocar os personagens entre a linha frontal, a linha intermediária e a retaguarda. Reserve poções para o trio se quiser e selecione Entrar na dungeon. A tela da dungeon mostra a formação, o combate ao vivo e os resultados do trio. Para voltar a ela, selecione Ver dungeon em Expedições.",
      "Cada incursão tem três ondas e termina com a Presa Ancestral. Cada vitória rende ouro e pode render itens. A dungeon não concede XP.",
      "Em Resultado do trio, a lista de itens mostra a raridade dos equipamentos. Selecione um item para ver a quantidade obtida pelo trio e, no caso de equipamentos, os atributos e requisitos de uso.",
      "Os três começam com vida e mana completas, sem descanso ou consumo de poções na entrada. O trio mantém os recursos restantes entre ondas da mesma incursão. Ao vencer o chefe ou fracassar, os três recuperam vida e mana por completo. A atividade dura até 12 horas a partir da entrada e termina antes se o trio fracassar três incursões seguidas. Para iniciar outra atividade no Covil, selecione Repetir dungeon.",
    ],
    keywords: "dungeon masmorra trio grupo formação posicionamento arrastar poções vida mana hp mp recuperação loot drop run boss pve",
    link: { name: "expeditions", label: "Ver Covil das Presas no mapa" },
  },
  {
    id: "inventario-e-equipamentos",
    title: "Inventário e equipamentos",
    icon: "bag",
    paragraphs: [
      "A conta compartilha ouro, materiais, consumíveis e equipamentos entre os personagens. Em Inventário, filtre os itens por tipo e raridade. Abra um equipamento para consultar bônus, requisitos e comparar com o que um personagem está usando.",
      "Você também pode equipar ou remover itens pela aba Equipamento da ficha. Cada peça só pode estar equipada em um personagem por vez. Trocar equipamento encerra a atividade PvE em andamento do personagem afetado.",
    ],
    keywords: "itens arma armadura poções carteira loot comum incomum raro épico lendário",
    link: { name: "inventory", label: "Abrir Inventário" },
  },
  {
    id: "arena",
    title: "Arena e treinamento",
    icon: "target",
    paragraphs: [
      "Em Arena, salve um trio com frente, meio e retaguarda. A formação serve para treinos, ataques e defesas e usa a build PvP de cada personagem. O trio começa cada combate com vida e mana cheias e luta sem consumíveis. Seus personagens podem continuar as atividades PvE durante a partida.",
      "Para treinar, escolha as classes, as posições e o nível de um trio de referência. O treino não gasta tentativas ranqueadas nem altera o Elo, e não dá XP, ouro ou itens. Revise o resultado e o replay em Treinos recentes.",
    ],
    keywords: "pvp duelo treino combate formação adversário",
    link: { name: "arena", label: "Abrir Arena" },
  },
  {
    id: "arena-ranqueada",
    title: "Arena ranqueada e ranking",
    icon: "shield",
    paragraphs: [
      "Quando a modalidade estiver habilitada, salve a formação e selecione Buscar adversário. As partidas são assíncronas, e seu trio também pode defender enquanto você está offline. O resultado atualiza o Elo das duas contas.",
      "Você acumula até 12 tentativas e recupera uma a cada duas horas. Uma tentativa é gasta quando uma partida como desafiante é concluída. Uma busca sem adversário elegível ou uma partida interrompida por falha técnica preserva a tentativa.",
      "Conclua cinco partidas como desafiante para entrar no ranking contínuo. A posição segue o Elo atual, e contas empatadas compartilham a posição. De Bronze a Lendário, cada divisão alcançada concede um título e um emblema permanentes, inclusive se você subir por uma defesa.",
    ],
    keywords: "pvp matchmaking rating classificação competitivo temporada bronze prata ouro platina diamante mestre lendário",
    link: { name: "arena", label: "Consultar Arena" },
  },
  {
    id: "relatorios-e-replays",
    title: "Relatórios e replays",
    icon: "arrow",
    paragraphs: [
      "Ao voltar ao jogo, o Resumo de atividades mostra os resultados já entregues à conta, como experiência, ouro, itens e poções consumidas. O detalhe de uma atividade mostra o progresso e o resultado mais recente.",
      "No detalhe da expedição ou dungeon, acompanhe o combate em andamento ou consulte o replay do último combate disponível. Os replays da arena ficam no histórico da modalidade. Você pode pausar, mudar a velocidade e ir direto ao resultado.",
    ],
    keywords: "relatório offline histórico registro batalha assistir recompensas",
  },
];

function normalize(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

const searchIndex = guideTopics.map((topic) => ({
  topic,
  title: normalize(topic.title),
  text: normalize([topic.title, ...topic.paragraphs, topic.keywords, topic.link?.label].join(" ")),
}));

export function searchGuide(query: string): readonly GuideTopic[] {
  const terms = normalize(query).match(/[\p{L}\p{N}]+/gu);
  if (terms === null) return guideTopics;

  const matches = searchIndex.filter(({ text }) => terms.every((term) => text.includes(term)));
  const matchesTitle = ({ title }: (typeof searchIndex)[number]) => terms.every((term) => title.includes(term));
  return [
    ...matches.filter(matchesTitle),
    ...matches.filter((entry) => !matchesTitle(entry)),
  ].map(({ topic }) => topic);
}
