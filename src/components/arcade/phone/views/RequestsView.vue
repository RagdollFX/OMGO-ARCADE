<!-- Reiter ANFRAGEN: Freundschaftsanfragen an mich (annehmen/ablehnen) und meine gesendeten (zurückziehen). -->
<script setup>
import Avatar from '../parts/Avatar.vue'
import requestsLogo from '../requests-logo.webp'
import { social, acceptFriend, declineFriend, cancelRequest } from '../../core/social.js'
</script>

<template>
  <section class="page">
    <header class="head">
      <div class="brand brand--img">
        <h1 class="brand__title"><img :src="requestsLogo" alt="Anfragen" class="brand__img" draggable="false" /></h1>
        <span class="brand__sub">{{ social.incoming.length }} NEU</span>
      </div>
    </header>

    <div class="list">
      <div v-if="!social.incoming.length && !social.outgoing.length" class="empty">
        <v-icon icon="mdi-email-outline" size="44" />
        <p>Keine offenen Anfragen.</p>
      </div>
      <template v-if="social.incoming.length">
        <div class="section-label"><span>AN DICH</span></div>
        <div v-for="r in social.incoming" :key="`in-${r.id}`" class="row row--static">
          <Avatar :name="r.username" />
          <span class="row__main">
            <span class="row__name">{{ r.username }}</span>
            <span class="row__sub">möchte dein Freund sein</span>
          </span>
          <span class="row__actions">
            <button type="button" class="round round--yes" aria-label="Annehmen" @click="acceptFriend(r.id)"><v-icon icon="mdi-check-bold" size="18" /></button>
            <button type="button" class="round" aria-label="Ablehnen" @click="declineFriend(r.id)"><v-icon icon="mdi-close-thick" size="18" /></button>
          </span>
        </div>
      </template>
      <template v-if="social.outgoing.length">
        <div class="section-label"><span>GESENDET</span></div>
        <div v-for="r in social.outgoing" :key="`out-${r.id}`" class="row row--static row--off">
          <Avatar :name="r.username" />
          <span class="row__main">
            <span class="row__name">{{ r.username }}</span>
            <span class="row__sub">wartet auf Antwort</span>
          </span>
          <button type="button" class="pill pill--ghost" @click="cancelRequest(r.id)">ZURÜCKZIEHEN</button>
        </div>
      </template>
    </div>
  </section>
</template>
