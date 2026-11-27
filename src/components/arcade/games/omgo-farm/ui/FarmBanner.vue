<template>
  <div class="farm-banner">
    <span>OMGO<br />FARM</span>
  </div>
</template>

<style scoped>
.farm-banner {
  display: flex;
  align-items: center;
  align-self: stretch;
  aspect-ratio: 256 / 66;
  flex-shrink: 0;
  padding-left: 6%;
  background: #b6d6cd url('./art/scenes/homestead.png') center / 100% 100% no-repeat;
  image-rendering: pixelated;
  text-align: left;
  border-bottom: 3px solid var(--f-edge);
}
.farm-banner span {
  color: #244f40;
  font: 400 clamp(18px, 4cqw, 32px) / 1.17 var(--f-pixel);
  text-shadow: 2px 2px #f8e9c6, 4px 4px #87a889;
}
</style>
