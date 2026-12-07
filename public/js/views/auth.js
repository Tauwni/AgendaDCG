// Verdict · écran de connexion et de création de compte (pseudo + mot de passe), hors claude.ai.
import * as Store from "../store.js";
import { h } from "../util.js";

export function needsGate() {
  return !Store.hasClaude() && !/claude|anthropic/.test(location.hostname) && !Store.session();
}

/** Affiche l'écran et se résout une fois connecté. */
export function gate() {
  return new Promise((done) => {
    let mode = "login";
    const box = h("div", { class: "auth" });
    document.body.appendChild(box);
    const draw = () => {
      const err = h("p", { class: "auth-err", role: "alert" });
      const pseudo = h("input", { type: "text", autocomplete: "username", autocapitalize: "none", spellcheck: "false", maxlength: "30", required: true });
      const pass = h("input", { type: "password", autocomplete: mode === "login" ? "current-password" : "new-password", minlength: "4", required: true });
      const pass2 = mode === "signup" ? h("input", { type: "password", autocomplete: "new-password", minlength: "4", required: true }) : null;
      const btn = h("button", { type: "submit", class: "btn primary big wide" }, mode === "login" ? "Se connecter" : "Créer mon compte");
      const submit = async (e) => {
        e.preventDefault();
        err.textContent = "";
        if (pass2 && pass.value !== pass2.value) { err.textContent = "Les deux mots de passe ne sont pas identiques."; return; }
        btn.disabled = true; btn.textContent = "Un instant…";
        try { await Store.auth(mode, pseudo.value, pass.value); box.remove(); done(); }
        catch (x) { err.textContent = x.message; btn.disabled = false; btn.textContent = mode === "login" ? "Se connecter" : "Créer mon compte"; }
      };
      const tab = (k, t) => h("button", { type: "button", class: "auth-tab" + (mode === k ? " on" : ""), "aria-pressed": String(mode === k), on: { click: () => { mode = k; draw(); } } }, t);
      box.replaceChildren(h("div", { class: "auth-card" },
        h("div", { class: "auth-brand" }, h("img", { src: "img/apple-touch-icon.png", alt: "" }), h("b", null, "Verdict")),
        h("div", { class: "auth-tabs" }, tab("login", "Connexion"), tab("signup", "Créer un compte")),
        h("h1", null, mode === "login" ? "Content de te revoir" : "Crée ton compte"),
        h("p", { class: "muted" }, mode === "login" ? "Ton pseudo et ton mot de passe : tu retrouves ta progression sur tous tes appareils." : "Choisis un pseudo et un mot de passe. Ta progression sera sauvegardée et tu la retrouveras sur ton téléphone comme sur ton ordinateur."),
        h("form", { on: { submit } },
          h("label", { class: "field" }, h("span", null, "Pseudo"), pseudo),
          h("label", { class: "field" }, h("span", null, "Mot de passe"), pass),
          pass2 ? h("label", { class: "field" }, h("span", null, "Confirme le mot de passe"), pass2) : null,
          err, btn),
        h("p", { class: "muted small" }, mode === "login" ? "Pas encore de compte ? " : "Déjà un compte ? ", h("button", { type: "button", class: "link-btn", on: { click: () => { mode = mode === "login" ? "signup" : "login"; draw(); } } }, mode === "login" ? "Créer un compte" : "Se connecter"))));
      setTimeout(() => pseudo.focus(), 50);
    };
    draw();
  });
}
