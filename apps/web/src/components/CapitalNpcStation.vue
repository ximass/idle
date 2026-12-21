<script setup lang="ts">
defineProps<{ npc: "ferreiro" | "mercador" | "receitas" }>();
</script>

<template>
  <svg class="npc-station" :data-station="npc" viewBox="0 0 36 30" aria-hidden="true" shape-rendering="crispEdges">
    <template v-if="npc === 'ferreiro'">
      <path fill="#201a17" d="M4 25h28v3H4zM8 18h17v9H8zM1 10h35v4h-4v3h-9v4H10v-4H4v-3H1z" />
      <path fill="#5e4332" d="M9 20h15v6H9z" />
      <path fill="#866149" d="M10 21h4v5h-4zM18 21h2v5h-2z" />
      <path fill="#52545a" d="M3 11h31v2h-4v2h-9v4h-8v-4H7v-2H3z" />
      <path fill="#838185" d="M4 11h29v2H4z" />
      <path fill="#ce8750" d="M16 10h8v2h-8z" />
      <g class="station-action forge-sparks" fill="#ffc171">
        <path d="M16 4h2v2h-2zM22 2h1v3h-1zM25 6h2v1h-2zM12 7h2v1h-2z" />
      </g>
    </template>
    <template v-else-if="npc === 'mercador'">
      <path fill="#211a16" d="M2 18h32v9H2zM25 7h4v3h2v7h-9v-7h3zM6 12h11v7H6zM16 14h6v4h-6z" />
      <path fill="#674832" d="M3 19h30v6H3z" />
      <path fill="#9a6b47" d="M4 19h28v2H4zM9 24h5v1H9zM22 22h7v1h-7z" />
      <path fill="#624b38" d="M26 8h2v3h2v5h-7v-5h3z" />
      <path fill="#946e46" d="M25 12h2v3h-2z" />
      <path fill="#ae803d" d="M7 13h9v5H7zM17 15h4v3h-4z" />
      <path fill="#e3b660" d="M8 13h7v1H8zM7 15h9v1H7zM17 15h4v1h-4z" />
      <g class="station-action coin-glint" fill="#fff0ae">
        <path d="M10 7h1v5h-1zM8 9h5v1H8zM18 12h2v1h-2z" />
      </g>
    </template>
    <template v-else>
      <path fill="#221b1b" d="M2 23h32v5H2zM6 17h21v6H6zM9 12h20v6H9zM26 8h5v15h-5z" />
      <path fill="#74513f" d="M4 24h28v2H4z" />
      <path fill="#453d55" d="M8 18h18v4H8z" />
      <path fill="#9c815e" d="M10 19h16v2H10z" />
      <path fill="#754639" d="M10 13h18v5H10z" />
      <path fill="#d5b785" d="M11 14h16v2H11z" />
      <path fill="#766359" d="M22 20h12v2H22z" />
      <path fill="#d5c18d" d="M27 8h3v13h-3z" />
      <path fill="#a6916b" d="M28 10h2v11h-2z" />
      <path class="station-action candle" fill="#ffbe6b" d="M28 3h1v2h1v3h-3V5h1z" />
      <path class="station-action page-edge" fill="#ead2a4" d="M11 12h17v2H11zM13 11h10v1H13z" />
    </template>
  </svg>
</template>

<style scoped>
.npc-station {
  position: absolute;
  z-index: 1;
  inset: auto auto 3% var(--station-left, 66%);
  width: 46%;
  height: auto;
  overflow: visible;
  pointer-events: none;
  filter: drop-shadow(1px 1px 0 #1c1714a6);
}
.npc-station[data-station="ferreiro"] { --station-left: -22%; }
.npc-station[data-station="receitas"] { --station-left: 65%; }
.forge-sparks, .coin-glint { opacity: 0; }
@media (prefers-reduced-motion: no-preference) {
  .station-action { animation-play-state: var(--station-motion, paused); }
  .forge-sparks {
    animation: station-sparks 2.9s steps(7, end) infinite;
    animation-play-state: var(--station-motion, paused);
  }
  .coin-glint {
    animation: station-coin 3.2s steps(5, end) infinite;
    animation-play-state: var(--station-motion, paused);
  }
  .candle {
    transform-origin: 79% 26%;
    animation: station-candle 1.5s steps(3, end) infinite;
    animation-play-state: var(--station-motion, paused);
  }
  .page-edge {
    animation: station-paper 3.8s steps(4, end) infinite;
    animation-play-state: var(--station-motion, paused);
  }
  @keyframes station-sparks {
    0%, 43%, 79%, 100% { opacity: 0; transform: translate(0, 4px); }
    50% { opacity: 1; transform: translate(0, 0); }
    68% { opacity: 0; transform: translate(3px, -7px); }
  }
  @keyframes station-coin {
    0%, 34%, 67%, 100% { opacity: 0; }
    45%, 53% { opacity: 1; }
  }
  @keyframes station-candle { 0%, 100% { scale: 1 1; } 58% { scale: 0.85 0.75; } }
  @keyframes station-paper {
    0%, 40%, 100% { transform: none; }
    55%, 62% { transform: translateY(-1px); }
  }
}
</style>
