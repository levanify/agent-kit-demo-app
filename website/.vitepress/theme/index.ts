import DefaultTheme from "vitepress/theme-without-fonts";
import "@fontsource-variable/geist";
import Home from "./Home.vue";
import "./style.css";

export default {
  extends: DefaultTheme,
  enhanceApp: ({ app }) => app.component("Home", Home),
};
