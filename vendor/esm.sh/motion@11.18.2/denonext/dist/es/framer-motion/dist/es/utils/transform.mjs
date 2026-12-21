/* esm.sh - motion@11.18.2/dist/es/framer-motion/dist/es/utils/transform */
import{interpolate as c}from"./interpolate.mjs";var p=t=>t&&typeof t=="object"&&t.mix,m=t=>p(t)?t.mix:void 0;function f(...t){let o=!Array.isArray(t[0]),n=o?0:-1,r=t[0+n],s=t[1+n],e=t[2+n],u=t[3+n],i=c(s,e,{mixer:m(e[0]),...u});return o?i(r):i}export{f as transform};
//# sourceMappingURL=transform.mjs.map