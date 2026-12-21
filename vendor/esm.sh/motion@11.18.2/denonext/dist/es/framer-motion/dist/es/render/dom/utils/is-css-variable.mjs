/* esm.sh - motion@11.18.2/dist/es/framer-motion/dist/es/render/dom/utils/is-css-variable */
var r=s=>t=>typeof t=="string"&&t.startsWith(s),a=r("--"),e=r("var(--"),n=s=>e(s)?i.test(s.split("/*")[0].trim()):!1,i=/var\(--(?:[\w-]+\s*|[\w-]+\s*,(?:\s*[^)(\s]|\s*\((?:[^)(]|\([^)(]*\))*\))+\s*)\)$/iu;export{a as isCSSVariableName,n as isCSSVariableToken};
//# sourceMappingURL=is-css-variable.mjs.map