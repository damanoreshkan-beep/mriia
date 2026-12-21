/* esm.sh - motion@11.18.2/dist/es/motion-dom/dist/es/utils/resolve-elements */
function t(n,u,i){var r;if(n instanceof Element)return[n];if(typeof n=="string"){let f=document;u&&(f=u.current);let o=(r=i?.[n])!==null&&r!==void 0?r:f.querySelectorAll(n);return o?Array.from(o):[]}return Array.from(n)}export{t as resolveElements};
//# sourceMappingURL=resolve-elements.mjs.map