import assert from "node:assert/strict";
import { test } from "node:test";
import { isMainScreen, libraryHrefForDiary, sectionOf, showsPhoneTabBar } from "../../apps/web/src/lib/sections";

test("the phone tab bar shows on main screens and where people keep wandering", () => {
  for (const path of [
    "/inicio",
    "/clubes",
    "/c/amigos",
    "/jogos",
    "/biblioteca",
    "/jogos/abc",
    "/listas/abc",
    "/perfil/abc",
  ])
    assert.equal(showsPhoneTabBar(path), true, path);
  for (const path of [
    "/perfil",
    "/perfil/abc/seguidores",
    "/jogos/abc/anotacoes",
    "/biblioteca/jogos",
    "/c/amigos/conversa",
    "/atividade",
    "/conta",
    "/novidades/abc",
    "/goty-2026",
  ])
    assert.equal(showsPhoneTabBar(path), false, path);
});

test("pages with the tab bar that are not main screens keep their own header", () => {
  for (const path of ["/jogos/abc", "/listas/abc", "/perfil/abc"]) assert.equal(isMainScreen(path), false, path);
});

test("each place belongs to one bar item", () => {
  assert.equal(sectionOf("/inicio"), "inicio");
  assert.equal(sectionOf("/goty-2026"), "inicio");
  assert.equal(sectionOf("/c/amigos/encontros"), "clube");
  assert.equal(sectionOf("/jogos/abc"), "buscar");
  assert.equal(sectionOf("/biblioteca/diario"), "biblioteca");
  assert.equal(sectionOf("/listas/abc"), "biblioteca");
  assert.equal(sectionOf("/conta"), null);
});

test("old diary tabs open the matching library page and keep their filters", () => {
  assert.equal(libraryHrefForDiary({ aba: "jogos" }), "/biblioteca/jogos");
  assert.equal(libraryHrefForDiary({ aba: "jogos", prateleira: "playing" }), "/biblioteca/jogos?status=playing");
  assert.equal(libraryHrefForDiary({ aba: "favoritos" }), "/biblioteca/jogos?favoritos=1");
  assert.equal(libraryHrefForDiary({ aba: "listas" }), "/biblioteca/listas");
  assert.equal(libraryHrefForDiary({ aba: "diario", registro: "abc" }), "/biblioteca/diario?registro=abc");
  assert.equal(libraryHrefForDiary({}), "/biblioteca/diario");
});
