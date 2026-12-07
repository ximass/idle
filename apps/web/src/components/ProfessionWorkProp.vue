<script setup lang="ts">
import type { ProfessionId } from "@medieval-rpg/contracts";
defineProps<{ job: ProfessionId | null; mineral: "copper" | "iron" | "silver" }>();
</script>

<template>
  <svg viewBox="0 0 84 70" aria-hidden="true" focusable="false" shape-rendering="crispEdges">
    <g v-if="job === 'mining'">
      <path fill="#242a29" d="M4 65v-7h4l5-12 6-2 5-12 10-3 8 3 8-4 12 4 9 10 4 12h5v11z"/>
      <path fill="#484b45" d="m8 60 7-13 13-1 7 7 7-1 7-13 13-5 8 10 5 16z"/>
      <path fill="#64665a" d="m14 47 10-13 11-3 6 5-7 15-6-7zm29-8 7-9 11 4-10 6-6 12z"/>
      <path fill="#3b403b" d="m34 53 7 0 5-7 7 5 12-8 5 6 5 11-28 1zm-22 1 13-6-1 7-10 3z"/>
      <path fill="#77756a" d="M25 35h3v1h-3zm-4 4h3v1h-3zm10 5h2v1h-2zm20-12h4v1h-4zm9 6h3v1h-3zm-5 4h2v1h-2zM13 52h2v1h-2z"/>
      <path fill="#2e3530" d="M18 51h2v1h-2zm14 7h4v1h-4zm16-6h3v1h-3zm19 4h3v1h-3zm-10 4h3v1h-3z"/>
      <path :fill="mineral === 'silver' ? '#a0b5be' : mineral === 'iron' ? '#a28b78' : '#b47b50'"
        d="m19 43 7-5 4 1-4 4-5 1zm17 6 8-10 5 0-4 5-4 1-2 5zm15 7 8-4 7 3-6 3-7 1z"/>
      <path :fill="mineral === 'silver' ? '#d1e0df' : mineral === 'iron' ? '#d0b6a1' : '#e0a66e'"
        d="m23 40 4-2 2 1-5 2zm18 2 3-3 4 0-4 2zm16 13 3-2 3 2-3 1z"/>
      <path fill="#252a26" d="M4 63h26v3H4zm40 0h36v3H44z"/>
    </g>
    <g v-else-if="job === 'woodcutting'">
      <path fill="#241b15" d="m14 63 9-7 2-25-3-10 3-9 23-4 14 9 3 14-7 6 1 19 9 7-8 4H18z"/>
      <path fill="#4c3222" d="m22 61 7-7 0-25 26-2-2 27 9 8-12 1-11-3-10 5z"/>
      <path fill="#815635" d="m29 30 8 1 0 24-7 5 2-12zm13 1 8-1-3 13 4 17-7-4-2-12z"/>
      <path fill="#a77b4e" d="m25 23 7-9 19-3 10 8 0 7-11 6-14-1-10-4z"/>
      <path fill="#c99b62" d="m28 22 7-7 14-2 10 6-4 6-11 3-11-2z"/>
      <path fill="#936f47" d="m36 18 12-2 7 3-4 4-8 2-7-3zm3 1-1 2 5 2 8-3-4-2z"/>
      <path fill="#36281c" d="m52 60 7-12 18-6 6 5-3 10-18 8z"/>
      <path fill="#755136" d="m57 58 5-7 17-6 3 3-4 7-16 7z"/>
      <path fill="#aa8253" d="m58 61 1-4 5-4 4 2-2 5-4 3z"/>
    </g>
    <g v-else-if="job === 'herbalism'">
      <path fill="#243327" d="m8 65 11-6 10-1 0-10 13 1 1-20 10 12 7-3 6 9 10 11 5 6z"/>
      <path fill="#5b7850" d="m32 61-7-17 6-6 7 12 4 9zm18 1 4-12 14-8-3 12zm-10-3 5-31 3-6 1 14-4 25z"/>
      <path fill="#869d60" d="m20 55 3-13 4-4 4 4-5 12zm29 2 4-11 10-7-3 7zm-8-11 2-17 3-4-1 14z"/>
      <path fill="#b3a16b" d="m41 28-3-6 6-6 4 5 7-1 0 7-7 3zm-20 15-4-5 4-6 7 3 0 5zm42 0-3-5 4-5 6 2-1 6z"/>
      <path fill="#e0caaa" d="M43 19h4v4h-4zm-24 16h4v3h-4zm44 0h4v3h-4z"/>
      <path fill="#557347" d="m10 63 9-8 11-3 6 9-9 4zm49-3 10-6 9 7-12 4z"/>
    </g>
    <g v-else>
      <!-- Bancada de madeira usada como base pelos cinco ofícios. -->
      <path fill="#2a201b" d="M6 38 20 32h57l5 7v7l-6 4v17H64V54H23v13H12V49H6z"/>
      <path fill="#825b3b" d="m8 38 15-5h52l5 6-5 4H8z"/>
      <path fill="#ab8056" d="m12 38 12-4h49l2 2H26l-8 3z"/>
      <path fill="#583e2b" d="M9 42h67v6H9zm5 7h7v15h-7zm52 0h8v15h-8zm-45 3h45v3H21z"/>
      <path fill="#8a6648" d="M14 49h2v14h-2zm52 0h2v14h-2zM11 43h58v1H11z"/>
      <path fill="#65452e" d="M17 45h15v1H17zm27 0h16v1H44zM17 49h2v9h-2zm52 1h2v9h-2z"/>
      <path fill="#bb9366" d="M20 39h10v1H20zm19-2h10v1H39zm18 3h14v1H57z"/>
      <path fill="#96724d" d="M15 40h28v1H15zm34-2h19v1H49zM25 45h19v1H25zm37 1h11v1H62z"/>
      <g v-if="job === 'blacksmithing'">
        <path fill="#21252a" d="M21 22h42l9 4-13 4-6 7H29v-4h7l2-4-12-2z"/>
        <path fill="#65696c" d="M21 22h42l8 3-11 2H31l-6-2z"/>
        <path fill="#9a9f9c" d="M24 22h34v2H24zM36 34h16v1H36z"/>
        <path fill="#a04c30" d="M46 25h11v2H46z"/>
        <path fill="#ec9d52" d="M47 25h6v1h-6z"/>
      </g>
      <g v-else-if="job === 'carpentry'">
        <path fill="#4f3321" d="M16 32 61 29l15 5-8 6-49-3z"/>
        <path fill="#ba8a57" d="m17 32 43-3 14 5-7 3-47-2z"/>
        <path fill="#d8ac6b" d="m23 32 34-2 9 2-28 1z"/>
        <path fill="#787976" d="m32 29 21-7 6 2-14 7H32z"/>
        <path fill="#613a26" d="m51 23 4-8 8 2 0 7-5 3z"/>
        <path fill="#c18a5a" d="m55 17 5 1 1 3-4 1z"/>
      </g>
      <g v-else-if="job === 'tailoring'">
        <path fill="#665069" d="M25 29 53 24l18 5-10 10-20-4-11 8-13-5z"/>
        <path fill="#997291" d="m27 30 28-5 13 4-9 5-18-4-12 10-9-3z"/>
        <path fill="#d9acbb" d="m29 31 12-2 17-1-3 2-14 1-10 6z"/>
        <path fill="#bd915f" d="M61 19h10v3h-2v8h2v3H61v-3h2v-8h-2z"/>
        <path fill="#b9a491" d="M63 23h6v5h-6z"/>
      </g>
      <g v-else-if="job === 'jewelcrafting'">
        <path fill="#48403c" d="M22 30h47l-5 9H26z"/>
        <path fill="#736657" d="M22 29h47v2H22z"/>
        <path fill="#c49c60" d="m31 30 4-2 5 3-2 4-5 0zm19 3 3-3 5 1 1 4-4 2z"/>
        <path fill="#548c83" d="m42 23 5-6 7 2 2 5-5 5-6-1z"/>
        <path fill="#a0c3a7" d="m43 23 5-5 4 2-3 3z"/>
      </g>
      <g v-else-if="job === 'alchemy'">
        <path fill="#293733" d="M22 16h10v4h-2v9l6 3v6H18v-6l6-3v-9h-2zm35 1h11v4h-2v6l5 4v7H55v-7l4-4v-6h-2z"/>
        <path fill="#548b77" d="M23 30h8l3 3v3H20v-3z"/>
        <path fill="#9ec29e" d="M23 32h7v1h-7zM25 21h2v7h-2z"/>
        <path fill="#875c78" d="M57 31h11l1 2v3H57z"/>
        <path fill="#c488a4" d="M59 32h7v1h-7zM60 22h2v5h-2z"/>
        <path fill="#b89a72" d="M23 16h8v3h-8zm35 1h9v3h-9z"/>
        <path fill="#b9a477" d="m38 32 6-5 8 2-2 6-8 1z"/>
      </g>
    </g>
  </svg>
</template>
