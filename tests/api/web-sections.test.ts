import assert from "node:assert/strict";
import { test } from "node:test";
import { isMainScreen, libraryHref, libraryHrefForDiary, libraryHrefForPath, libraryTabOf, sectionOf, showsPhoneTabBar } from "../../apps/web/src/lib/sections";

test("the phone tab bar shows on main screens and where people keep wandering", () => {
  for (const path of [
    "/inicio",
    "/clubes",
    "/c/amigos",
    "/jogos",
    "/biblioteca",
    "/jogos/abc",
    "/listas/abc",
    "/biblioteca/lista",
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

test("old diary tabs open the matching library tab and keep their filters", () => {
  assert.equal(libraryHrefForDiary({ aba: "jogos" }), "/biblioteca");
  assert.equal(libraryHrefForDiary({ aba: "jogos", prateleira: "playing" }), "/biblioteca?status=playing");
  assert.equal(libraryHrefForDiary({ aba: "favoritos" }), "/biblioteca?favoritos=1");
  assert.equal(libraryHrefForDiary({ aba: "listas" }), "/biblioteca?aba=listas");
  assert.equal(libraryHrefForDiary({ aba: "diario", registro: "abc" }), "/biblioteca?aba=diario&registro=abc");
  assert.equal(libraryHrefForDiary({}), "/biblioteca?aba=diario");
});

test("library tabs live on one page", () => {
  assert.equal(libraryHref(), "/biblioteca");
  assert.equal(libraryHref("jogos", { status: "playing", aba: "listas" }), "/biblioteca?status=playing");
  assert.equal(libraryHref("listas"), "/biblioteca?aba=listas");
  assert.equal(libraryTabOf("diario"), "diario");
  assert.equal(libraryTabOf("anotacoes"), "jogos");
  assert.equal(libraryTabOf(undefined), "jogos");
  assert.equal(isMainScreen("/biblioteca"), true);
  assert.equal(libraryHrefForPath("/biblioteca/jogos", { status: "want" }), "/biblioteca?status=want");
  assert.equal(libraryHrefForPath("/biblioteca/diario"), "/biblioteca?aba=diario");
  assert.equal(libraryHrefForPath("/biblioteca/listas/"), "/biblioteca?aba=listas");
  assert.equal(libraryHrefForPath("/biblioteca/anotacoes"), "/biblioteca");
  assert.equal(libraryHrefForPath("/biblioteca"), null);
});
