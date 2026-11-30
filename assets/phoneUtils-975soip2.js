/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */const i=/[\u0660-\u0669]/g,n=/[\u06F0-\u06F9]/g,s=r=>r.replace(i,e=>String(e.charCodeAt(0)-1632)).replace(n,e=>String(e.charCodeAt(0)-1776));function c(r){const e=s(String(r||"")).trim();if(!e)return"";let t=e.replace(/\D/g,"");return t?(t.startsWith("00")&&(t=t.slice(2)),/^2001[0125]\d{8}$/.test(t)&&(t=`20${t.slice(3)}`),/^01[0125]\d{8}$/.test(t)?`20${t.slice(1)}`:/^1[0125]\d{8}$/.test(t)?`20${t}`:/^0[2-9]\d{7,8}$/.test(t)?`20${t.slice(1)}`:t):""}export{c as n};
