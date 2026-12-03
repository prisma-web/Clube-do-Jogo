import assert from "node:assert/strict";
import { test } from "node:test";
import { isMainScreen, libraryHrefForDiaryTab, sectionOf, showsPhoneTabBar } from "../../apps/web/src/lib/sections";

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

test("old diary tabs open the matching library page", () => {
  assert.equal(libraryHrefForDiaryTab("jogos"), "/biblioteca/jogos");
  assert.equal(libraryHrefForDiaryTab("favoritos"), "/biblioteca/jogos");
  assert.equal(libraryHrefForDiaryTab("listas"), "/biblioteca/listas");
  assert.equal(libraryHrefForDiaryTab("diario"), "/biblioteca/diario");
  assert.equal(libraryHrefForDiaryTab(null), "/biblioteca/diario");
});
