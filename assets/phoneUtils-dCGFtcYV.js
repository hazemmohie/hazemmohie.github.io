/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */const n=/[\u0660-\u0669]/g,s=/[\u06F0-\u06F9]/g,i=e=>e.replace(n,r=>String(r.charCodeAt(0)-1632)).replace(s,r=>String(r.charCodeAt(0)-1776));function a(e){const r=i(String(e||"")).trim();if(!r)return"";let t=r.replace(/\D/g,"");return t?(t.startsWith("00")&&(t=t.slice(2)),/^2001[0125]\d{8}$/.test(t)&&(t=`20${t.slice(3)}`),/^01[0125]\d{8}$/.test(t)?`20${t.slice(1)}`:/^1[0125]\d{8}$/.test(t)?`20${t}`:/^0[2-9]\d{7,8}$/.test(t)?`20${t.slice(1)}`:t):""}function c(e){return i(String(e??"")).trim()}function o(e){return c(e).replace(/[^\d]/g,"")}export{c as d,a as n,o as p};
