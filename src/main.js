import { createApp } from 'vue'
import { Button, ConfigProvider, Field, Tabbar, TabbarItem } from 'vant'
import 'vant/lib/index.css'
import App from './App.vue'
import './style.css'

createApp(App).use(Button).use(ConfigProvider).use(Field).use(Tabbar).use(TabbarItem).mount('#app')
if (!window.QDIIPulseNative && import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(console.error)
}
