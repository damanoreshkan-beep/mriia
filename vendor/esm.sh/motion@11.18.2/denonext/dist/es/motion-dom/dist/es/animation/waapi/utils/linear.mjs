/* esm.sh - motion@11.18.2/dist/es/motion-dom/dist/es/animation/waapi/utils/linear */
import{progress as s}from"../../../../../../motion-utils/dist/es/progress.mjs";var g=(e,o,i=10)=>{let t="",n=Math.max(Math.round(o/i),2);for(let r=0;r<n;r++)t+=e(s(0,n-1,r))+", ";return`linear(${t.substring(0,t.length-2)})`};export{g as generateLinearEasing};
//# sourceMappingURL=linear.mjs.map