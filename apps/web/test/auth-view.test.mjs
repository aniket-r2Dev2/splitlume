import test from "node:test";
import assert from "node:assert/strict";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {Auth} from "../.test-build/apps/web/src/auth-view.js";
import {authCopy,passphraseMin,passphraseMax} from "../.test-build/apps/web/src/auth-contract.js";
const actions={authenticate(){},restore(){}};
function screen(exists,message=""){return renderToStaticMarkup(createElement(Auth,{exists,message,actions}))}
test("new profile uses password creation constraints and no overwrite checkbox",()=>{
 const html=screen(false);
 assert.ok(html.includes(authCopy.title(false)));
 assert.ok(html.includes("Your name"));assert.ok(html.includes('autoComplete="new-password"'));
 assert.ok(html.includes('minLength="'+passphraseMin+'"'));assert.ok(html.includes('maxLength="'+passphraseMax+'"'));
 assert.ok(html.includes(authCopy.submit(false)));assert.ok(!html.includes('name="overwrite"'));
});
test("locked profile requires overwrite consent for recovery and hides name",()=>{
 const html=screen(true);
 assert.ok(html.includes(authCopy.title(true)));assert.ok(!html.includes("Your name"));
 assert.ok(html.includes('autoComplete="current-password"'));
 assert.match(html,/<input[^>]*type="checkbox"[^>]*>/);
 assert.ok(html.includes(authCopy.restoreConsent));assert.ok(html.includes(authCopy.restoreNotice));
 assert.ok(html.includes(authCopy.restoreSubmit));assert.ok(html.includes(authCopy.privacy));
});
test("status messages are escaped and focusable",()=>{
 const html=screen(true,"<script>alert(1)</script>");
 assert.ok(html.includes('role="alert"'));assert.ok(html.includes('tabindex="-1"')||html.includes('tabIndex="-1"'));
 assert.ok(html.includes("&lt;script&gt;"));assert.ok(!html.includes("<script>"));
});
