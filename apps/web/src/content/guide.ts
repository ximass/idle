import type { IconName } from "../components/icons";

interface GuideTopic {
  readonly id: string;
  readonly title: string;
  readonly icon: IconName;
  readonly paragraphs: readonly string[];
  readonly keywords?: string;
  readonly link?: {
    readonly name: "home" | "team" | "expeditions" | "professions" | "inventory" | "capital" | "market" | "arena";
    readonly label: string;
  };
}

export const guideTopics: readonly GuideTopic[] = [
  {
    id: "primeiros-passos",
    title: "Primeiros passos",
    icon: "keep",
    paragraphs: [
      "Recrute seu primeiro personagem no Acampamento ou em Heróis, depois abra Mundo e escolha Campos Verdes no mapa. O personagem já começa com a arma inicial da classe equipada, e a primeira vez que a conta recruta cada classe traz 5 Poções de vida menor.",
      "No Acampamento, veja quem está livre, quem está em atividade e o último resultado confirmado. Ver batalha leva ao combate ativo; Ver resultado abre os detalhes da atividade encerrada. O reinício é manual, inclusive quando a atividade chega ao limite de 12 horas.",
      "Quando há dois ou mais heróis livres, sem contar quem terminou uma coleta ou fabricação, e todos eles já tiveram uma atividade, Reiniciar todos repete com um toque a última atividade de cada um; um trio guardado volta à dungeon. Se algum herói livre ainda não teve atividade, use Iniciar atividades livres. Quem terminou uma coleta ou fabricação reinicia em Profissões.",
      "Abra Primeiros passos para aprender a distribuir pontos, preparar habilidades, entrar na dungeon e treinar na arena. Use Ficha junto do retrato para configurar cada herói.",
    ],
    link: { name: "home", label: "Abrir Acampamento" },
  },
  {
    id: "navegacao",
    title: "Navegação e telas do jogo",
    icon: "keep",
    paragraphs: [
      "A atividade principal ocupa a tela inteira: o Acampamento, o combate de uma expedição ou dungeon, a coleta, a fabricação e os replays. Os retratos no canto superior esquerdo mostram nível, vida e mana de cada herói; toque em um deles para levar o palco até ele. O botão com a fogueira volta ao Acampamento, e o botão + recruta um herói enquanto houver vaga.",
      "No canto superior direito ficam o ouro, o botão Drops, com um aviso quando há itens novos, e o menu da conta. A barra na base reúne as seções: Acampamento, Mundo, Heróis, Bolsa, Arena, Profissões, Capital, Mercado e Guia. No celular ela mostra cinco itens e Mais, que abre as demais seções e a conta.",
      "Mundo, Heróis, Bolsa, Arena, Profissões, Capital, Mercado e Guia abrem por cima da atividade. No computador aparecem como janela grande, e o palco continua ao fundo, sem reiniciar a cena. No celular cada seção é uma tela própria. Use Voltar ao jogo, o botão de fechar ou Esc para voltar à atividade.",
      "Sob o retrato de cada herói livre há o botão Reiniciar: um toque repete a última expedição dele, com o local, as poções reservadas e o limiar de vida que você usou da última vez. Se a última atividade foi uma dungeon e os três heróis estão livres, o trio volta à dungeon na mesma formação, com a última reserva de poções usada nela, limitada ao estoque. Se foi uma coleta ou fabricação, o botão abre as Profissões com o personagem selecionado, sem iniciar nada. Sem atividade anterior, o botão Iniciar abre o palco do herói com o formulário. No cartão do herói livre, o reinício aparece logo abaixo do nome, com destino e poções. Para mudar o local, as poções ou o limiar de uma expedição, selecione Alterar configuração. O reinício é sempre manual.",
      "No canto superior direito, o atalho Missão mostra a missão atual. Quando há recompensa pronta, ele indica Receber: um toque resgata e um aviso mostra o ouro e os itens recebidos. Sem recompensa pronta, o toque abre o Diário de missões.",
      "A barra de navegação mostra um número nas seções que pedem atenção: Heróis, com os heróis que têm pontos de atributo ou de habilidade para distribuir; Arena, quando as tentativas ranqueadas estão acumuladas no máximo e a regeneração seria desperdiçada; Profissões, com os heróis cuja última coleta ou fabricação terminou; e Mercado, com os anúncios expirados. No celular, o número de Profissões aparece no menu Mais.",
      "O jogo se atualiza sozinho enquanto você está conectado. Nas telas de atividade, o texto Atualizado há alguns segundos mostra a idade dos números ao lado dele. Durante uma expedição em ondas, eles são relidos a cada inimigo derrotado; o restante da conta segue o seu próprio ritmo. Toque no texto para atualizar tudo agora, se precisar.",
      "Durante a batalha, toque em PV para conferir a vida de cada combatente. No modo simplificado, esses valores ficam sempre visíveis. Em Detalhes, consulte o resultado confirmado, os itens obtidos e, nas dungeons, a formação e o balanço do trio. A luta continua enquanto você consulta esses dados. Use o celular em retrato.",
    ],
    keywords: "navegação menu barra inferior dock hud pv pontos de vida detalhes combate replay retratos painel janela tela cheia voltar ao jogo celular mais atalhos fogueira reiniciar iniciar retrato herói livre um toque trio atalho missão receber aviso número badge notificação pontos tentativas atualizado atualizar sincronizar atualização automática",
    link: { name: "home", label: "Abrir Acampamento" },
  },
  {
    id: "missoes",
    title: "Missões",
    icon: "check",
    paragraphs: [
      "Abra Diário de missões no Acampamento para ver o objetivo atual, seu progresso e a recompensa. O atalho indica quando há uma recompensa pronta. No topo da tela, o atalho Missão faz o mesmo sem sair da atividade: com Receber, um toque resgata a recompensa; sem recompensa pronta, abre o Diário de missões. Selecione Ver todas as missões para abrir a lista completa em um diálogo. Na missão em andamento, o link que começa com Ir para, como Ir para o Mundo, abre a tela onde ela é cumprida.",
      "São 10 missões em cadeia linear: uma de cada vez, na ordem. A missão seguinte fica bloqueada até que você receba a recompensa da anterior, e o progresso dela já aparece na lista. As missões vão de recrutar o primeiro herói a vencer encontros na Orla do Bosque.",
      "Quando o objetivo é cumprido, o botão Receber recompensa aparece no cartão. Confirme no diálogo para receber o ouro e os itens, que vão para o ouro e o inventário compartilhados da conta. A recompensa é única por conta: cada missão paga uma vez, e repetir a confirmação não paga de novo.",
      "As recompensas são ouro, Poções de vida menores e materiais básicos. Nenhuma missão dá equipamento.",
      "O progresso conta o que o servidor já liquidou. Uma atividade em andamento pode atualizar a missão quando terminar ou for atualizada, por exemplo ao abrir o Acampamento ou o Resumo de atividades.",
    ],
    keywords: "missão quest objetivo cadeia linear recompensa única receber cartão início progresso concluídas atalho topo hud diário resgatar um toque ir para destino",
    link: { name: "home", label: "Abrir Acampamento" },
  },
  {
    id: "equipe-e-classes",
    title: "Equipe e classes",
    icon: "party",
    paragraphs: [
      "Em Heróis, selecione Recrutar personagem, escolha a classe e confirme em Recrutar. Você pode manter até três personagens ativos, cada um de uma classe diferente. As classes disponíveis são Guerreiro, Arqueiro, Mago, Ladino, Clérigo e Paladino. Na primeira vez que a conta recruta cada classe, além da arma inicial, ela recebe 5 Poções de vida menor no inventário. Dispensar e recrutar de novo a mesma classe não concede outra vez.",
      "Selecione um herói para abrir a ficha em Equipamento. Selecione um espaço junto ao retrato para consultar ou trocar a peça. Atributos, Habilidades e Profissões ficam nas outras abas. Dispensar o personagem libera a vaga e a classe, mas ele perde o nível e a experiência acumulados. Os equipamentos voltam à Bolsa.",
      "Em Heróis, abra Prévia das classes para comparar os seis personagens e suas poses de repouso, caminhada, ataque e defesa, mesmo sem tê-los na equipe. Essa prévia é arte de classe: não equipa itens nem troca o visual do combate.",
    ],
    keywords: "recrutar recrutamento vaga nome ficha personagem heróis elenco prévia sprite animação poções iniciais primeira vez arma inicial",
    link: { name: "team", label: "Abrir Heróis" },
  },
  {
    id: "atributos-e-progressao",
    title: "Atributos e progressão",
    icon: "spark",
    paragraphs: [
      "Cada nível distribui cinco pontos automaticamente conforme a classe e dá dois pontos livres. Na aba Atributos da ficha, distribua os pontos livres entre Força, Inteligência, Vitalidade, Agilidade e Espírito.",
      "Os botões − e + ajustam um ponto. O +5 soma cinco, ou o que restar, e aparece quando há ao menos cinco pontos livres. Máx. coloca todos os restantes. Nada é salvo até Aplicar; Desfazer descarta a distribuição.",
      "Você pode pagar ouro para redefinir a distribuição e recuperar os pontos livres investidos. A tela mostra o preço antes da confirmação. Aplicar ou redefinir pontos encerra a atividade PvE em andamento do personagem.",
    ],
    keywords: "subir de nível status stats reset respec xp distribuir pontos máx +5",
  },
  {
    id: "habilidades-e-builds",
    title: "Habilidades e builds",
    icon: "book",
    paragraphs: [
      "Na aba Habilidades da ficha, todas as habilidades da classe aparecem juntas, agrupadas por especialização. Cada cartão identifica a habilidade como Ativa ou Passiva. As aprendidas exibem o rank atual. Passe o mouse ou dê foco para ver uma prévia; clique ou toque para ler o efeito e conferir as armas compatíveis.",
      "Você começa com 1 ponto e pode escolher qualquer habilidade da classe desde o nível 1. Ganha mais 1 ponto nos níveis 5, 10, 15 e assim por diante. Para aprender ou aprimorar uma habilidade até o rank 5, abra os detalhes e confirme Usar 1 ponto.",
      "Abra Configuração de combate para preparar as builds separadas de PvE e PvP. Cada uma comporta até quatro ativas e duas passivas. Na ordem que você definir, o personagem usa a primeira ação disponível cuja condição seja atendida. O ataque básico preenche os intervalos.",
      "Ao montar o Clérigo, o ataque mágico aumenta o dano de Julgamento Sagrado e de cada pulso de Chama Divina. Para o Paladino, Golpe Justo usa o ataque físico e Martelo Divino usa o ataque mágico.",
      "Redefinir habilidades custa ouro, devolve os pontos gastos e limpa as duas configurações de combate. Mudanças que afetam a build PvE encerram a atividade em andamento.",
    ],
    keywords: "pontos nível aprender ativa passiva especialização estratégia prioridade condição recarga mana reset respec",
  },
  {
    id: "expedicoes",
    title: "Expedições",
    icon: "sword",
    paragraphs: [
      "Cada expedição é solo e rende XP de combate, ouro e itens. Em Expedições, escolha Campos Verdes no mapa ou inicie a atividade pelo personagem. Em Equipe, escolha quem vai partir. Região mostra os requisitos; em Encontros, escolha um inimigo e percorra as páginas de drops para consultar itens e chances.",
      "O jogo lembra, para cada herói, o último local, as poções reservadas e o Limiar de vida para usar poção. O formulário já abre com esses valores quando o local ainda está liberado, e o reinício rápido (Reiniciar sob o retrato, no cartão do herói livre ou Reiniciar todos no Acampamento e no Resumo de atividades) usa a mesma configuração. A reserva nunca passa do estoque: se faltar poção, a expedição começa com as que existem e um aviso informa a reserva reduzida.",
      "Enquanto você ainda não escolheu a reserva de um herói, a expedição sugere levar as Poções de vida menor disponíveis, até 5. A quantidade já aparece preenchida no formulário e na descrição do reinício, e você pode mudá-la antes de partir. Depois que você altera a quantidade, inclusive para zero, o jogo guarda a sua escolha e não sugere outra.",
      "Em Campos Verdes e nas quatro localidades do Bosque de Eldoria, a expedição ao vivo acontece em um mapa visto de cima, próprio de cada local. O herói caminha entre as clareiras, os inimigos chegam caminhando de fora da vista (ou saem de trás de árvores e pedras, quando a tela mostra uma área grande demais) e os caídos ficam onde tombaram até sumir. A câmera segue o herói. Use Aumentar zoom e Diminuir zoom, a roda do mouse ou o gesto de pinça para escolher entre 1×, 2× e 3×; em telas muito grandes, o menor zoom pode ficar indisponível. Arraste o mapa para olhar em volta e use Centralizar no herói para a câmera voltar a segui-lo. O zoom escolhido fica guardado neste navegador. O mapa só muda a apresentação: ataques, dano e recompensas são os mesmos. No modo simplificado não há cena animada: o fundo mostra o mesmo mapa parado, com o chão, as árvores e as pedras. A arena e os replays de combates antigos, sem ondas, usam o campo fixo.",
      "Em Campos Verdes, na Orla do Bosque, no Matagal Sussurrante e no Vale das Brumas, os inimigos chegam em ondas. Uma onda nova pode surgir antes de a anterior cair, e os inimigos se acumulam em volta do herói. No Cauteloso e no Normal, um ataca por vez enquanto os outros aguardam ao redor; no Agressivo, dois atacam juntos. Quem já chegou pode ser atingido, e habilidades em área acertam todos os que chegaram. Cada inimigo derrotado rende as recompensas na hora, mesmo que o combate termine em derrota, e a expedição termina na primeira morte. O cartão do combate mostra a onda atual e quantos inimigos estão em campo. Em PV aparecem o herói, os inimigos de pé e a contagem dos caídos, e Abates, no resultado, conta os monstros derrotados. O Replay do último combate mostra as ondas no mesmo mapa; ele só existe depois que um combate termina por inteiro, então uma atividade parada antes disso não tem replay. Uma expedição iniciada antes das ondas continua como começou.",
      "Ao iniciar, escolha o Ritmo. Cauteloso: um inimigo por onda, com menos risco e menos recompensa. Normal, já marcado: um ou dois inimigos por onda, um atacando por vez, é a referência. Agressivo: dois inimigos por onda e dois atacando juntos, com mais mortes e mais recompensa. O ritmo muda o XP, o ouro e a chance de materiais; a chance de equipamento não muda.",
      "Nas simulações de teste, o Cauteloso rendeu de 80% a 87% do Normal por hora, com bem menos mortes. O Agressivo rendeu de 114% a 131%, contando que a expedição seja reiniciada após cada morte, e perto do nível mínimo ela costuma durar poucos minutos. São medidas de simulação, não uma garantia.",
      "O Cauteloso e o Normal abrem no nível da localidade. O Agressivo pede mais alguns níveis: 7 em Campos Verdes, 15 na Orla do Bosque, 20 no Matagal Sussurrante e 22 no Vale das Brumas. Os ritmos bloqueados aparecem com o nível exigido. O jogo lembra o ritmo de cada herói e o usa no formulário, no Reiniciar de um toque, no Reiniciar todos e em Iniciar atividades livres. Se ele não estiver liberado no destino, a expedição sai no Normal e um aviso explica. O ritmo da expedição em andamento aparece no cartão da atividade e em Detalhes, e o resumo da expedição encerrada também o mostra. A Clareira do Carvalho Oco não tem ritmo.",
      "Após a busca inicial, o personagem passa de um combate ao outro sem descansar. Ao assistir ao vivo, você vê o golpe final e a queda antes da troca de inimigo. O modo simplificado mostra o encontro atual sem esperar pela animação. O personagem mantém a vida, a mana e as recargas restantes. Ao reservar poções, ajuste Limiar de vida para usar poção entre 1% e 100%. O padrão é 50%. Ao atingir esse valor ou menos, o personagem vivo usa uma poção automaticamente, antes do próximo golpe, mesmo no mesmo instante de combate.",
      "Na reserva, digite a quantidade ou use −, +, +10 e Máx. Em Iniciar atividades livres, cada herói em expedição solo mostra o destino e as poções que serão reservadas.",
      "Se você partiu com poções e terminou um combate vivo no limiar ou abaixo dele com a reserva vazia, a expedição termina. Ao encerrar uma atividade, as poções restantes voltam ao inventário.",
      "A expedição pode continuar enquanto a conta está conectada e por até 12 horas por ausência, mas esse é só o limite: ela termina na primeira morte ou quando falta poção, o que pode acontecer em poucos minutos. Para ficar muito tempo fora, coleta e fabricação ocupam o personagem por até 12 horas. Se o personagem morrer, ele sai da expedição com o progresso e as recompensas já obtidas. Ao iniciar manualmente outra expedição após a morte, ele volta com vida e mana completas. Cada personagem tem uma atividade produtiva por vez: expedição, dungeon, coleta ou fabricação.",
      "O Bosque de Eldoria é a segunda região do mapa e tem quatro localidades solo. A Orla do Bosque, a partir do nível 10, tem ursos do bosque, aranhas-gigantes e a Tecelã Venenosa. O Matagal Sussurrante, a partir do nível 14, tem salteadores, fogos-fátuos e o Capitão Salteador. O Vale das Brumas, a partir do nível 17, tem fogos-fátuos, esqueletos guardiões e a Alma Penada. Cada personagem só parte se tiver o nível mínimo da localidade, e o painel mostra Requer nível N para quem ainda não chegou lá. Os equipamentos que caem no Bosque incluem anéis e colares novos, que servem a todas as classes.",
      "A Clareira do Carvalho Oco, a partir do nível 20, tem um único encontro: o chefe Guardião do Carvalho Oco, que reaparece após cada combate se o personagem sobreviver. O combate acontece na própria clareira, diante do carvalho, é mais longo que o dos outros encontros e pode durar até 3 minutos. Cada vitória deixa um Fragmento do Carvalho Oco. Na Joalheria, 80 fragmentos, com outros materiais, fabricam o Amuleto de Cerne ou o Anel de Cerne, ambos de raridade Rara.",
      "No resultado da expedição, selecione um item obtido para ver os detalhes e a quantidade recebida. A lista mostra a raridade de cada equipamento. Equipamentos de raridades diferentes aparecem em entradas separadas.",
      "Os equipamentos obtidos não dependem das classes da sua equipe. Um item de outra classe também é uma recompensa válida: você pode equipá-lo em outro personagem que o use, anunciá-lo no Mercado, vendê-lo ao Mercador ou reciclá-lo no Ferreiro.",
    ],
    keywords: "expedição reiniciar reinício rápido configuração lembrada última configuração offline desconectado loot drop farm pve consumíveis poção poções limiar vida equipamento outra classe eldoria bosque região orla matagal sussurrante vale das brumas clareira carvalho oco guardião chefe fragmento tecelã capitão salteador alma penada ritmo cauteloso normal agressivo risco recompensa nível mínimo mortes recuperando forças hp mp cooldown recarga morte duração curta ausência longa mapa câmera zoom aumentar diminuir aproximar afastar centralizar no herói arrastar pinça roda do mouse campos verdes mapa do bosque onda ondas acúmulo acumular inimigos em campo cercado área abates",
    link: { name: "expeditions", label: "Abrir Expedições" },
  },
  {
    id: "dungeons",
    title: "Dungeons",
    icon: "keep",
    paragraphs: [
      "O Covil das Presas é uma dungeon Normal para três personagens livres, cada um a partir do nível 6. Em Expedições, abra o Covil no mapa ou selecione Entrar na dungeon. No painel do Covil, arraste pela alça ou selecione duas posições para trocar os personagens entre a linha frontal, a linha intermediária e a retaguarda. Em Poções, ajuste a reserva do trio se quiser. Em Salas, consulte as ondas, os inimigos e os drops de cada sala. Selecione Entrar na dungeon para partir. A tela da dungeon mostra a formação, o combate ao vivo e os resultados do trio. Para voltar a ela, selecione Ver dungeon em Expedições.",
      "O Covil das Presas continua sendo a única dungeon; o Bosque de Eldoria tem só expedições solo. Cada incursão tem quatro salas, cada uma em duas ondas: na primeira, cinco Lobos do Covil; na segunda, um javali e cinco lobos; na terceira, dois javalis e quatro lobos; na quarta, a sala do chefe, a Presa Ancestral e quatro lobos.",
      "Até seis inimigos ficam vivos em campo, e dois atacam por vez. Os heróis lutam juntos, a linha frontal mais perto dos inimigos, depois a intermediária e a retaguarda. Quem cai continua no chão. Cada sala paga ouro e itens uma vez, quando todas as ondas caem; não há recompensa por inimigo. Uma sala dura até 1 minuto, e a do chefe, até 2 minutos. Derrota ou empate encerra a incursão. A dungeon não concede XP.",
      "Ao vivo e no replay, a dungeon é um mapa do covil: entre uma sala e outra, o trio caminha pela passagem, e volta à primeira sala ao começar outra incursão. A câmera acompanha o trio, com os mesmos controles de zoom, arrastar e centralizar das expedições. O cartão do combate mostra Sala, Onda e quantos inimigos estão em campo, e PV lista os três heróis e os inimigos de pé.",
      "Em Resultado do trio, a lista de itens mostra a raridade dos equipamentos. Selecione um item para ver a quantidade obtida pelo trio e, no caso de equipamentos, os atributos e requisitos de uso.",
      "Os três começam com vida e mana completas. Na Reserva de poções, o campo Limiar de vida para usar poção vale para qualquer integrante. A cura sai da reserva compartilhada e ocorre assim que um personagem vivo atinge o limiar ou fica abaixo dele, antes do próximo golpe. Se as poções acabarem, o trio segue em combate.",
      "O jogo lembra, neste navegador, as poções e o limiar usados em cada dungeon e abre o formulário com eles, limitados ao estoque. A falta de estoque não diminui a preferência guardada. A aba Formação mostra quantas poções estão reservadas.",
      "O trio mantém os recursos restantes entre as salas da mesma incursão. Ao vencer o chefe ou fracassar, os três recuperam vida e mana por completo. A atividade dura até 12 horas a partir da entrada e termina antes se o trio fracassar três incursões seguidas. Para iniciar outra atividade no Covil, selecione Repetir dungeon.",
      "Em Balanço da dungeon, veja a sala mais alta, o desfecho da última tentativa concluída, quem caiu primeiro quando esse registro existe, as poções usadas e reservadas no início e o equipamento mais raro da atividade. Use esses dados para revisar a formação ou abrir a ficha depois de encerrar a atividade.",
      "Os equipamentos da dungeon, como os das expedições, podem ser de qualquer classe, e não só das classes do trio.",
    ],
    keywords: "dungeon masmorra covil salas sala do chefe ondas passagem mapa matilha javalis presa ancestral trio grupo formação posicionamento arrastar poções vida mana hp mp recuperação loot drop run boss pve",
    link: { name: "expeditions", label: "Ver Covil das Presas no mapa" },
  },
  {
    id: "profissoes",
    title: "Profissões",
    icon: "pickaxe",
    paragraphs: [
      "Cada personagem tem oito profissões: Mineração, Lenhador e Herbologia, de coleta, e Ferraria, Marcenaria, Costura, Joalheria e Alquimia, de fabricação. Abra Profissões na barra inferior (no celular, em Mais), escolha o personagem pelos botões no alto, que mostram livre ou ocupado, e use as abas Coleta e Fabricação. A aba Profissões da ficha mostra os níveis e leva à mesma tela pelo botão Coletar ou fabricar.",
      "Na aba Coleta, a lista de locais mostra o nível exigido e marca os bloqueados. O local escolhido mostra a profissão, o requisito de nível, a duração do ciclo, o que rende e a experiência por ciclo. Alguns pontos têm uma chance de render itens extras. Selecione Coletar para começar. Cada ciclo concluído entrega os materiais ao inventário da conta e dá experiência na profissão.",
      "Na aba Fabricação, a lista de receitas indica disponível, faltam insumos, falta ouro, nível insuficiente ou desconhecida. Filtros limita a lista por profissão ou por disponibilidade: Todas as receitas, Conhecidas pela conta ou Posso fabricar. O cartão da receita mostra o produto, a duração, a experiência, o ouro, o requisito e os insumos com o seu estoque.",
      "Escolha a quantidade com −, +, +10 e Máx., que respeita insumos, ouro, o limite de 12 horas e o que já está na fila. Com a fila vazia, Fabricar abre a revisão da reserva; se você voltar sem iniciar, nada fica na fila. Para juntar receitas, use Adicionar à fila e depois Abrir fila, que revisa a fila inteira. Cada unidade consome os insumos e o ouro da receita só ao terminar.",
      "A fila é fixa: você escolhe receitas e quantidades e não pode alterá-la depois de iniciada. Ela tem até 16 receitas diferentes e não pode passar de 12 horas. A janela Fila de fabricação consulta o servidor, reserva os insumos e o ouro de toda a fila e só libera Iniciar fabricação se houver o suficiente. Os produtos de uma fila não servem de insumo para as entradas seguintes dela. Fabrique o refino e o produto final em filas separadas. O equipamento fabricado tem a raridade definida pela receita.",
      "O nível de cada profissão é do personagem, e cada ciclo ou unidade dá experiência só a ele. As receitas são da conta: algumas já vêm conhecidas, outras são aprendidas quando qualquer personagem alcança o nível indicado na profissão, e outras são vendidas pelo Vendedor de receitas, na Capital. Para fabricar, o personagem que vai produzir precisa ter o nível exigido pela receita.",
      "O Bosque de Eldoria traz três pontos de coleta: Clareira de flor-da-lua (Herbologia, nível 6, rende Flor-da-lua), Veio de prata (Mineração, nível 8, rende Minério de prata) e Bosquete de pau-ferro (Lenhador, nível 8, rende Tora de pau-ferro). Eles exigem só o nível da profissão, não o nível de expedição da localidade que aparece no nome.",
      "A região também libera quinze receitas, que o personagem aprende ao alcançar o nível indicado. Alquimia: Destilar essência de flor-da-lua, Preparar poção concentrada e Preparar reserva de poções. Ferraria: Fundir barra de prata e Forjar espada longa de ferro. Marcenaria: Serrar tábua de pau-ferro e Fabricar livro de encantamentos. Costura: Tecer tecido de seda e Costurar gibão de couro. Joalheria: Fundir anel de espinheira, Entalhar colar de espinheira, Fundir sinete do salteador, Lapidar pendente do luar, Forjar amuleto de cerne e Forjar anel de cerne.",
      "As cadeias começam nos materiais do Bosque: o Minério de prata vira Barra de prata, a Tora de pau-ferro vira Tábua de pau-ferro e a Flor-da-lua vira Essência de flor-da-lua. A Seda de aranha e o Pelego de urso vêm de combates na Orla do Bosque, e o Fragmento do Carvalho Oco, da Clareira do Carvalho Oco. A Seda de aranha vira Tecido de seda na Costura. Fabrique cada refino em uma fila e os produtos finais em outra.",
      "Coleta e fabricação ocupam o personagem como uma expedição, e ele só tem uma atividade por vez. Elas continuam mesmo offline e duram no máximo 12 horas a partir do início, esteja você conectado ou não. Equipar itens, distribuir atributos e mudar habilidades não as interrompem.",
      "Na atividade em andamento, o herói trabalha em uma cena própria do ofício, como a mina, o horto ou a forja. A coleta indica o tempo estimado do ciclo, e a oficina mostra somente unidades confirmadas. A preferência de movimento reduzido mantém a cena estática. Não há replay de profissão.",
      "Para encerrar, selecione Parar coleta ou Parar fabricação e confirme. A coleta termina ao fim do ciclo atual, que é entregue, e até lá o personagem não pode ser dispensado. A fabricação encerra na hora. As unidades concluídas ficam com você, a unidade em andamento não gera produto parcial, e os insumos e o ouro dela e das unidades não iniciadas voltam à conta. Toque em Atualizado há alguns segundos para atualizar o andamento confirmado pelo servidor. O resultado mostra os produtos, a experiência por profissão e o ouro consumido ou devolvido.",
    ],
    keywords: "coleta coletar fabricar fabricação crafting craft produção receita receitas fila minério madeira erva mineração lenhador herbologia ferraria marcenaria costura joalheria alquimia materiais insumos nível xp eldoria flor-da-lua prata pau-ferro seda pelego fragmento cerne espinheira filtros quantidade máximo",
    link: { name: "professions", label: "Abrir Profissões" },
  },
  {
    id: "inventario-e-equipamentos",
    title: "Inventário e equipamentos",
    icon: "bag",
    paragraphs: [
      "A conta compartilha ouro, materiais, consumíveis e equipamentos. Na Bolsa, filtre por Equipamentos, Materiais ou Consumíveis e por raridade. Você também pode ordenar equipamentos por Mais recentes ou Maior raridade. A grade mostra nome, raridade e quantidade ou quem usa a peça.",
      "Selecione um equipamento para ver, de uma vez, o que cada herói usa naquele espaço e quem pode usar a nova peça. Espaços vazios e requisitos de classe ou nível aparecem separados. Abrir a janela não equipa nada.",
      "Em Equipar em, cada personagem mostra se o item serve a ele, ou o motivo, como a classe ou o nível exigido. Mago e Clérigo compartilham todos os equipamentos, inclusive armas, mãos secundárias e itens criados para só uma das duas classes. As habilidades continuam com as próprias exigências de arma: um Mago com maça não usa habilidades que exigem cajado. Se a build PvE ou PvP salva usa habilidades que exigem outra arma, a troca de arma é recusada até você removê-las.",
      "Na aba Equipamento da ficha, abra um espaço para ver a peça atual e as opções livres da Bolsa. A lista começa pelos itens que atendem à classe e ao nível do herói, depois mostra os que exigem um nível maior e, por último, os de outras classes. Em cada grupo, a maior raridade aparece primeiro. Busque pelo nome ou marque Só compatíveis para ocultar as peças de outras classes.",
      "Cada opção livre mostra a diferença para a peça equipada, ou os bônus do item com o espaço vazio. No computador, clique na linha para fixar a prévia e use Trocar por este (ou Equipar). No celular, toque na linha para abrir os detalhes e confirmar. Examinar uma peça não a equipa.",
      "Cada peça só pode estar equipada em um personagem por vez. Trocar equipamento encerra a expedição ou a dungeon em andamento do personagem afetado, mas não interrompe uma coleta nem uma fabricação.",
      "Armas, mãos secundárias, armaduras e acessórios têm arte própria na Bolsa e na ficha. A raridade continua indicada pelo texto e pela moldura, não pela cor do material. Anéis e colares têm ícones próprios, mas não são desenhados sobre o personagem.",
      "Um equipamento aprimorado mostra o nível \"+N\" ao lado do nome, no inventário, nos espaços da ficha e nas janelas do item. No diálogo do item, Aprimorar no Ferreiro abre a tentativa, até +10, e Anunciar no Mercado cria um anúncio.",
      "Ao abrir um equipamento livre, você também pode usar Vender ao Mercador ou Reciclar, sempre com confirmação. Em um material que o Mercador compra, Vender ao Mercador leva à Capital. Para anunciar, vender ou reciclar um equipamento em uso, remova-o antes com o botão Remover de, seguido do nome da classe.",
    ],
    keywords: "bolsa grade itens arma armadura poções carteira loot comum incomum raro épico lendário mago clérigo compartilhado outra classe aprimorado mais",
    link: { name: "inventory", label: "Abrir Bolsa" },
  },
  {
    id: "capital",
    title: "Capital",
    icon: "coin",
    paragraphs: [
      "Abra a Capital pelo Mundo, pela barra inferior ou, no celular, pelo menu Mais. Na Praça dos Ofícios, toque no personagem ou na sua placa para destacar o posto e mostrar o atendimento abaixo da cena: o Ferreiro fica junto à forja, o Mercador no toldo verde e o Vendedor de receitas junto à estante. Os três atendem à conta inteira, com ouro e inventário compartilhados.",
      "O Mercador não vende itens. Obtenha materiais em expedições, dungeons e coletas. Na aba Materiais, informe a quantidade (ou use Tudo) e selecione Vender. Na aba Equipamentos, busque pelo nome, filtre por raridade e marque os itens um a um ou use Selecionar, que marca até 100 na ordem exibida e deixa de fora os aprimorados. A escolha continua ao mudar de filtro ou página; Limpar desfaz. Selecione Vender escolhidos e confira quantidade, raridades e total antes de Confirmar venda. Equipamentos em uso não aparecem.",
      "O preço de um equipamento depende da raridade e do nível exigido. O aprimoramento não altera o preço e se perde na venda. Se o preço mudar, nenhum item é vendido até você confirmar a nova cotação. O Mercador não compra Pó de aprimoramento.",
      "O Vendedor de receitas vende receitas de profissão que não se aprendem subindo de nível. Cada uma mostra a profissão, o nível exigido, o que produz e o preço. Selecione Comprar receita e confirme. Cada receita é comprada uma vez, vale para a conta inteira e passa a aparecer como Conhecida em Profissões. Comprar não dispensa o nível: o personagem que fabrica ainda precisa da profissão no nível exigido.",
    ],
    keywords: "npc praça dos ofícios forja estante banca conversa mercador comprar vender loja ouro vendedor de receitas receita comprar receita venda a npc preço fixo poção material vender em lote selecionar vários",
    link: { name: "capital", label: "Abrir Capital" },
  },
  {
    id: "ferreiro",
    title: "Ferreiro: aprimoramento e reciclagem",
    icon: "anvil",
    paragraphs: [
      "Na Capital, fale com o Ferreiro junto à forja para acessar Aprimoramento e Reciclagem. Não confunda o Ferreiro com a profissão Ferraria: o Ferreiro é um NPC da conta, e a Ferraria é uma profissão de fabricação do personagem.",
      "O Aprimoramento sobe um equipamento de +0 até +10, um nível por tentativa. Selecione Aprimorar no atendimento do Ferreiro, ou use Aprimorar no Ferreiro no diálogo do item no inventário. Filtre a lista por Todos, Equipados ou Livres. A janela mostra o aprimoramento atual, a chance de sucesso, classificada como Alta, Média ou Baixa, e o custo em ouro e Pó de aprimoramento contra o que você tem. A chance diminui a cada nível. Na seção Item, uma tabela mostra os atributos do item agora e se a tentativa der certo.",
      "Selecione Tentar aprimorar para confirmar. Se der certo, o item sobe um nível. Se falhar, o ouro e o pó são gastos, mas o item não é destruído e o nível não diminui. A janela mostra o sorteio e o que foi gasto. Se a cotação mudar antes da confirmação, nada é gasto e você confere o novo custo e a nova chance. Itens no +10 não podem ser aprimorados.",
      "Itens equipados também podem ser aprimorados, e os atributos do personagem mudam na hora em caso de sucesso. Se o personagem estiver em expedição ou na dungeon, a tentativa encerra a atividade, com ou sem sucesso, e mantém as recompensas dos encontros concluídos. Uma coleta ou fabricação continua.",
      "O Pó de aprimoramento só vem da Reciclagem. Ela destrói equipamentos para sempre e devolve pó, nunca ouro. Itens equipados não podem ser reciclados. Um item aprimorado também perde o aprimoramento, mas devolve parte do pó investido além do pó-base, que depende do item. Nada é reciclado sozinho: toda reciclagem mostra uma prévia e espera a sua confirmação. Se faltar Pó de aprimoramento, use Ir para a Reciclagem na própria janela do aprimoramento.",
      "Em Escolher itens, busque pelo nome, filtre por raridade e marque até 100 equipamentos livres, um a um ou com Selecionar, que deixa de fora os aprimorados. Selecione Ver prévia: ela mostra as raridades, destaca Raro ou superior, lista o pó de cada item e o Pó total a receber e aponta os itens que ficam de fora, com o motivo. Confirme em Reciclar. Se algo mudar depois da prévia, nada é reciclado e você a refaz.",
      "Em Regras salvas, crie até 10 regras com Nova regra. Cada uma tem Nome da regra, Raridade máxima, Nível mínimo do item até, Espaço do equipamento e a opção Incluir itens aprimorados. Selecione Executar para ver a prévia da regra e confirmar. Uma regra nunca age sozinha. Se ela casar com mais de 100 itens, a prévia lista os 100 primeiros, e você executa a regra de novo depois para os próximos. Use Editar e Excluir para ajustar as regras. Excluir uma regra não afeta nenhum item.",
    ],
    keywords: "ferreiro aprimorar aprimoramento melhorar upgrade refinar reciclar reciclagem desmontar pó de aprimoramento regra regras salvas prévia falha chance +10 npc capital reciclar em lote selecionar vários",
    link: { name: "capital", label: "Abrir Ferreiro" },
  },
  {
    id: "mercado",
    title: "Mercado",
    icon: "scales",
    paragraphs: [
      "No Mercado, você compra e vende itens com outros jogadores a preço fixo. Na aba Comprar, filtre os anúncios por tipo, item, espaço, classe, raridade, aprimoramento e nível exigido. Os anúncios aparecem do menor ao maior preço por unidade, com o nome de usuário do vendedor. Você não pode comprar seus próprios anúncios.",
      "Para vender, use a aba Vender ou selecione Anunciar no Mercado ao abrir o item no inventário. Defina o preço por unidade e a duração de 1, 3 ou 7 dias. Equipamentos são anunciados um por vez, e um item equipado precisa ser removido do personagem antes. Materiais e consumíveis podem ser comprados em parte, e você pode ter um anúncio aberto por item. Depois de publicado, o anúncio não pode ser editado.",
      "Anunciar é gratuito. A cada venda, o Mercado retém uma taxa de 5% e você recebe o valor líquido. A taxa fica fixada no anúncio. Antes de publicar, a tela mostra o menor preço anunciado e quanto o Mercador da Capital pagaria pelo item, e avisa quando o líquido fica abaixo desse valor.",
      "O item anunciado sai do inventário e não pode ser equipado, aprimorado, reciclado nem vendido ao Mercador até o anúncio terminar. Em Meus anúncios, selecione Cancelar para recuperar o restante. O anúncio expirado deixa de ser vendido, mas o item só volta ao inventário quando você selecionar Recolher. A aba Histórico mostra suas compras e vendas, com a outra conta, a taxa e o líquido.",
    ],
    keywords: "comércio comprar vender anúncio leilão loja preço taxa troca jogadores username vendedor recolher expirado",
    link: { name: "market", label: "Abrir Mercado" },
  },
  {
    id: "arena",
    title: "Arena e treinamento",
    icon: "target",
    paragraphs: [
      "Na Arena, monte o trio no quadro de formação: linha frontal, linha intermediária e retaguarda. Se escolher um herói que já ocupa outra posição, os dois trocam de lugar. Salve a formação para usá-la em treinos, ataques e defesas, com a build PvP de cada personagem. O trio começa cada batalha com vida e mana cheias e luta sem consumíveis. Atividades PvE continuam durante a partida.",
      "O treino e a ranqueada usam as mesmas regras de combate. Na Arena, o dano é reduzido para prolongar as lutas, a defesa absorve menos dano e os críticos são mais frequentes e fortes. Golpe Brutal, Redemoinho e Meteoro aproveitam menos o poder de ataque do que no PvE. Disparo Preciso, Ataque Furtivo e Lâmina Envenenada aproveitam mais. Os custos de mana e as recargas continuam iguais.",
      "Para treinar, escolha as classes, as posições e o nível de um trio de referência. O treino não gasta tentativas ranqueadas nem altera o Elo, e não dá XP, ouro ou itens. Revise o resultado e o replay em Treinos recentes.",
      "Se a formação estiver completa, mas ainda não salva, o botão vira Salvar e treinar: ela é salva antes do combate e passa a valer também na ranqueada. Se o salvamento falhar, o treino não começa.",
    ],
    keywords: "pvp duelo treino combate formação adversário salvar e treinar crítico dano mitigação",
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
      "Ao voltar ao jogo, o Resumo de atividades mostra os resultados já entregues à conta, como experiência, ouro, itens e poções consumidas. O detalhe de uma atividade mostra o progresso e o resultado mais recente. Coletas e fabricações aparecem com os ciclos ou as unidades, a experiência de profissão e o ouro consumido ou devolvido, mas não têm combate nem replay.",
      "No Resumo de atividades, Reiniciar todos inicia de novo os heróis livres com a última configuração lembrada de cada um (um trio guardado volta à dungeon) e mostra o resultado de cada herói, inclusive os que não puderam começar. Ver drops abre os drops recentes quando houve itens no período. Quem terminou uma coleta ou fabricação também fica de fora aqui. Nada reinicia sem o seu toque.",
      "Durante uma expedição ou dungeon, selecione Replay para rever o último combate disponível. Depois de encerrar a atividade, use Ver último combate. Os replays da arena ficam no histórico da modalidade. Você pode pausar, mudar a velocidade e ir direto ao resultado.",
      "Durante uma expedição ou dungeon no desktop, os drops da atividade aparecem no canto inferior direito, até cinco por página. Abra Histórico para ver os até 30 drops recentes da conta; em telas menores, use o botão Drops no cabeçalho. Busque pelo nome, filtre por tipo ou origem e ordene por data, nome ou raridade. Abra um equipamento para ver as peças do mesmo espaço em todos os heróis, sem escolher um por vez. Em Bônus, compare os atributos de cada herói com os do item. O atalho abre a ficha sem trocar o equipamento.",
      "No campo, o Guerreiro ergue a arma para um golpe pesado. Com o Escudo de madeira equipado na mão secundária, o Paladino avança com o escudo à frente. O Ladino pode contornar a linha de frente para a estocada e dar um passo para trás quando aparece “Esquiva”. Essas animações não alteram o dano, a chance de esquiva ou a formação salva. Reduzir o movimento no sistema desativa o passo de esquiva e os rastros dos golpes.",
      "Com um arco equipado, o Arqueiro puxa a corda e solta a flecha. O Mago concentra a magia na arma ou na mão. O Clérigo ergue a arma e uma cruz dourada marca a conjuração. O dano e a cura aparecem no alvo quando o efeito se confirma. Reduzir o movimento no sistema desativa o brilho da preparação.",
      "Nos golpes diretos, o alvo recua mais com um golpe pesado e reage mais rápido à adaga e à flecha. Um crítico sustenta a pose de impacto por um instante. Faíscas metálicas indicam bloqueio, mesmo quando parte do dano passa. Reduzir o movimento no sistema desativa o recuo e as faíscas.",
      "Quando uma barreira absorve vários golpes por completo em sequência, “Absorvido ×3”, por exemplo, indica três golpes no mesmo alvo.",
      "A formação define onde o trio entra em cada encontro. Depois do primeiro avanço, quem luta corpo a corpo permanece perto do adversário em vez de voltar ao lugar inicial a cada golpe. Quem ataca à distância mantém espaço para disparar ou conjurar. Se o alvo muda, a luta segue da posição atual. O deslocamento no palco não muda a seleção de alvos, o alcance das habilidades nem o resultado registrado.",
      "O dano crítico aparece em dourado com uma exclamação. A cura mostra o valor recuperado em verde. Bolhas verdes indicam veneno, chamas indicam queimadura e cristais azuis indicam congelamento. O sinal permanece até a última aplicação terminar ou ser removida. As habilidades ativas têm desenhos próprios. Por exemplo, Duplo Disparo mostra duas flechas quando os dois disparos constam no replay, mesmo que uma erre. O desenho da conjuração não garante acerto nem efeito persistente. As passivas não têm animação de lançamento.",
      "No campo e no replay, a luz acompanha feitiços como Meteoro e Lança de Gelo. As sombras mudam de direção e os impactos mexem na folhagem ou levantam partículas do solo, conforme a região. A luz, a poeira e a névoa são efeitos visuais e não alteram o dano nem a precisão.",
      "Golpes pesados e críticos diretos podem sacudir a cena brevemente. Ao vencer o chefe final, os sobreviventes comemoram e aparece “Dungeon concluída”. Reduzir o movimento no sistema mantém o aviso e desativa a vibração, as faíscas, as partículas de queda e a comemoração.",
      "No mapa, heróis e monstros aparecem de costas ao caminhar para o alto da tela. Um monstro que espera abaixo do herói também pode ficar de costas até entrar na luta. Entre os golpes, heróis e criaturas ajustam a postura sem deslizar pelo chão. Quando são derrotados, animais e aranhas caem, enquanto espíritos se dissipam. A barra de vida do monstro desaparece na derrota. Os gestos e efeitos de ambiente pausam junto com o replay. Use Modo simplificado para ver a batalha sem a cena animada; reduzir movimento nas configurações do sistema mantém as poses estáticas de repouso e derrota.",
    ],
    keywords: "relatório resumo retorno reiniciar todos ver drops offline histórico registro batalha assistir recompensas drops loot comparar equipamento crítico cura veneno queimadura congelamento vitória chefe impacto movimento reduzido iluminação sombras cenário arqueiro arco flecha mago clérigo cajado conjuração recuo impacto bloqueio faíscas adaga trio flanco formação repouso queda dissipação monstros de costas caminhada direção",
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
