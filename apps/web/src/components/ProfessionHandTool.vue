<script setup lang="ts">
import type { ProfessionId } from "@medieval-rpg/contracts";
defineProps<{ job: ProfessionId }>();
</script>

<template>
  <!-- O zero do viewBox é o centro da empunhadura. A textura da mão é desenhada na frente. -->
  <svg viewBox="-8 -15 37 30" width="74" height="60" shape-rendering="crispEdges" aria-hidden="true" focusable="false">
    <g v-if="job === 'mining'" data-tool="pickaxe">
      <!-- Cabo termina no olhal. A barra de aço atravessa o cabo e afina nas duas pontas opostas. -->
      <path fill="#201915" d="m-7 5 4-4L15-10l4 1 1 3-3 3L-4 10z"/>
      <path fill="#8f613d" d="m-6 5 22-14 2 1 0 2-22 14z"/>
      <path fill="#c39961" d="m-4 5 20-13h2L-4 7z"/>
      <path fill="#22282a" d="M6-15h5l7 4 4 5 4 5 3 7-4-1-6-7-5-5-4-5z"/>
      <path fill="#7f8986" d="m8-14 3 0 7 4 4 5 3 5 3 5-3-2-6-6-6-5-3-4z"/>
      <path fill="#adb9b3" d="m8-14 4 1 6 4 3 4-2 0-3-4-5-3zM23-2l4 5 1 2-4-3z"/>
      <path fill="#434e50" d="m12-10 3 0 5 5-1 2-3 0-4-4z"/>
      <path fill="#a88962" d="m15-8 2-1 2 2-2 2z"/>
    </g>
    <g v-else-if="job === 'woodcutting'" data-tool="wood-axe">
      <!-- Olhal e talão de um lado, lâmina e barba abrem para o outro, fora do eixo do cabo. -->
      <path fill="#231a15" d="m-7 8 2-4 7-4 10-8 4-3 4 3-3 4-4 2-9 6-7 7-3 0z"/>
      <path fill="#976a42" d="m-5 8 8-7 11-9 3-1 1 2-6 4-9 7-6 5z"/>
      <path fill="#c69a65" d="m-4 7 6-5 11-9 4-1-4 3L3 3l-6 5z"/>
      <path fill="#222828" d="m11-12 5-2 4 3 7-1 2 4-1 4-3 5-5 4-4 0v-5l-2-3-3-3-3-1z"/>
      <path fill="#5e6867" d="m10-10 6-3 4 3 7-1 1 3-1 4-3 4-5 4h-2v-4l-2-4-4-3z"/>
      <path fill="#9aa8a4" d="m20-10 7-1 1 3-1 4-3 4-5 4h-2l6-6 2-4 1-4z"/>
      <path fill="#c7cec0" d="m27-10 1 2-1 4-3 4-4 3 4-5 2-4z"/>
      <path fill="#333e3e" d="m11-9 5-3 4 3-2 4-4 1-3-3z"/>
      <path fill="#9e805b" d="m14-9 2-2 2 2-1 3-3-1z"/>
    </g>
    <g v-else-if="job === 'blacksmithing'">
      <path fill="#211914" d="m-6 7 3-5 17-10 1-5 7-1 6 5-2 5-8 1-3-2L-3 10z"/>
      <path fill="#9b6841" d="m-5 7 2-4L15-7l1 2L-3 8z"/>
      <path fill="#635d57" d="m15-10 5-3 6 3 1 2-2 3-7 1-3-2z"/>
      <path fill="#b9ac94" d="m16-10 4-2 5 2-4 2z"/>
    </g>
    <g v-else-if="job === 'carpentry'">
      <path fill="#281c18" d="m-5-2 5-3 7 1 1 3 20 3-2 7-2-2-2 2-2-2-2 2-2-2-2 2-2-3-2 1-7-2-7 1-2-5z"/>
      <path fill="#858984" d="m7 0 19 3-1 4-2-1-2 1-2-2-2 1-2-2-3 1-5-2z"/>
      <path fill="#c0beb0" d="m8 0 17 3-1 1-16-3z"/>
      <path fill="#90603d" d="m-4-1 4-3 6 1 1 5-3 3-6-1zm2 0v3h5v-3z" fill-rule="evenodd"/>
    </g>
    <g v-else-if="job === 'tailoring'">
      <path fill="none" stroke="#be9aa4" stroke-width="1.2" d="M-5 11q7 3 8-6t7 0q5 3 7-4"/>
      <path fill="#736766" d="m-2 2 20-7 5 1-4 2-20 6z"/>
      <path fill="#e2d3bc" d="m-1 2 19-7 3 1-4 1-18 6z"/>
    </g>
    <g v-else-if="job === 'jewelcrafting'">
      <path fill="#291e17" d="m-5 3 2-6 8-3 5 1 14 4 4 2-6 1-16-1L1 5z"/>
      <path fill="#8e613d" d="m-4 3 2-5 7-3 5 1-2 5-7 3z"/>
      <path fill="#b5aaa0" d="m9-4 14 4 4 1-5 1-13-3z"/>
    </g>
    <g v-else-if="job === 'alchemy'">
      <path fill="#172a27" d="m-4 2 2-5 7-4 1-5 5-3 7 1 4 5-3 6 4 3-3 5-9 1-5-3-6 2z"/>
      <path fill="#648975" d="m-3 2 2-4 8-4 0-5 5-2 5 1 3 4-2 3 2 4-2 4-7 1-4-4-7 3z"/>
      <path fill="#a6c9a0" d="m8-10 4-2 4 1 1 3-5-1-3 2z"/>
      <path fill="#647e42" d="m7-5 10-1 2 4-2 4-6 1-3-5z"/>
      <path fill="#b7c975" d="m8-5 9-1 1 2-9 1z"/>
      <path fill="#c3a078" d="m18-5 4 2-1 3-4-1z"/>
    </g>
    <g v-else>
      <path fill="#252823" d="m-5 1 2-4 7-1 6 2 10-5 5 1-6 5 7 4-2 3-13-3-5 3-9-1z"/>
      <path fill="#707c6c" d="m5-2 5 1 11-5 3 1-9 5 9 3-1 2-13-3-5 2z"/>
      <path fill="#aaaea0" d="m10-1 11-5 2 1-12 6z"/>
      <path fill="#88553d" d="m-4 1 2-3 5-1 2 2-3 2-3 1 4 1 3-1-1 2-5 1-3-2z"/>
    </g>
  </svg>
</template>
