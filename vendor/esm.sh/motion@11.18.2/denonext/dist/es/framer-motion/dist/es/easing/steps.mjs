/* esm.sh - motion@11.18.2/dist/es/framer-motion/dist/es/easing/steps */
import{clamp as o}from"../utils/clamp.mjs";function h(t,a="end"){return n=>{n=a==="end"?Math.min(n,.999):Math.max(n,.001);let d=n*t,e=a==="end"?Math.floor(d):Math.ceil(d);return o(0,1,e/t)}}export{h as steps};
//# sourceMappingURL=steps.mjs.map