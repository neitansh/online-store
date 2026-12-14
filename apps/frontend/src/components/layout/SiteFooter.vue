<script setup lang="ts">
defineOptions({ name: 'SiteFooter' })

import FooterLink from '@/components/layout/FooterLink.vue'
</script>

<template>
  <footer class="border-t border-ink/15 bg-ink text-paper">
    <div class="shell py-14 sm:py-20">
      <div class="grid gap-12 lg:grid-cols-12">
        <div class="lg:col-span-6">
          <p class="font-display text-lg font-semibold tracking-[-0.05em]">PC STORE</p>
          <p class="mt-5 max-w-xl font-display text-[clamp(2rem,4.5vw,4.8rem)] font-semibold uppercase leading-[0.9] tracking-[-0.05em]">
            Точность<br /><span class="text-copper-light">как стандарт.</span>
          </p>
        </div>
        <div class="grid grid-cols-2 gap-8 text-sm lg:col-span-3">
          <div class="flex flex-col gap-1 sm:gap-3">
            <p class="eyebrow text-paper/55">Магазин</p>
            <FooterLink to="/products?category=PREBUILT" class="hover:text-copper-light">Сборки</FooterLink>
            <FooterLink to="/products" class="hover:text-copper-light">Комплектующие</FooterLink>
            <FooterLink to="/cart" class="hover:text-copper-light">Корзина</FooterLink>
          </div>
          <div class="flex flex-col gap-1 sm:gap-3">
            <p class="eyebrow text-paper/55">Аккаунт</p>
            <FooterLink to="/account" class="hover:text-copper-light">Профиль</FooterLink>
            <FooterLink to="/orders" class="hover:text-copper-light">Заказы</FooterLink>
            <FooterLink to="/auth/login" class="hover:text-copper-light">Войти</FooterLink>
          </div>
        </div>
        <div class="flex flex-col justify-between gap-6 lg:col-span-3">
          <p class="max-w-xs text-sm leading-6 text-paper/65">Компьютеры, готовые сборки и комплектующие для работы, творчества и исследований.</p>
          <p class="font-mono text-[10px] uppercase tracking-[0.18em] text-paper/55">© 2026 PC STORE</p>
        </div>
      </div>
    </div>
  </footer>
</template>
