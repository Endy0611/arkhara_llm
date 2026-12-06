import { boot } from "./boot";

boot(window as Parameters<typeof boot>[0], document.currentScript);