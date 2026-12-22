'use strict';
// Deliberately avoid host class names such as .row, .switch, .card and .menu.
// Poi/Bootstrap rules (including clearfix pseudo-elements) otherwise enter our grid.
module.exports=`
.fds4{box-sizing:border-box;width:100%;height:100%;overflow:auto;padding:12px;font-size:14px;line-height:1.4;text-align:left;container-type:inline-size;min-width:0}
.fds4 *{box-sizing:border-box}
.fds4 .fds4-header{display:flex;justify-content:space-between;gap:12px;align-items:center;margin:0 0 12px;flex-wrap:wrap}
.fds4 h2{font-size:19px;margin:0 0 4px}.fds4 h3{font-size:16px;margin:0 0 12px;font-weight:600}
.fds4 small,.fds4 .fds4-muted{opacity:.8}
.fds4 .fds4-section{display:block;border:1px solid rgba(128,128,128,.36);border-radius:7px;padding:12px;margin:0 0 12px;min-width:0;text-align:left}
.fds4 .fds4-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,116px),1fr));gap:8px;margin:10px 0 12px}
.fds4 .fds4-card{border:1px solid rgba(128,128,128,.28);border-radius:5px;padding:9px;min-width:0;overflow-wrap:anywhere}
.fds4 .fds4-card strong{display:block;font-size:20px;margin:3px 0}.fds4 .fds4-card small{display:block}.fds4 .fds4-card strong.fds4-card-text{font-size:15px}
.fds4 .fds4-actions{display:flex;flex-wrap:wrap;gap:5px;align-items:center;margin:0 0 10px}
.fds4 button{font:inherit;line-height:1.3;cursor:pointer;padding:6px 10px;margin:0;min-height:32px;max-width:100%;white-space:normal;border:1px solid rgba(128,128,128,.32);border-radius:3px;color:inherit;background:rgba(128,128,128,.12)}
.fds4 button:not(:disabled):hover{background:rgba(128,128,128,.28)}.fds4 button:disabled{opacity:.45;cursor:default}
.fds4 button.fds4-primary{background:#2f6eb5;color:white;border-color:#377bc4}.fds4 button.fds4-danger{color:inherit;border-color:#a66161}.fds4 button.fds4-confirm-danger{background:#aa454b;color:white}
.fds4 button:focus-visible,.fds4 input:focus-visible,.fds4 select:focus-visible{outline:2px solid #82afe6;outline-offset:2px}
.fds4 .fds4-menu-wrap{position:relative;min-width:0}.fds4 .fds4-menu{position:absolute;top:calc(100% + 3px);left:0;z-index:10;min-width:142px;max-width:calc(100vw - 30px);background:#2e3842;color:#f0f2f5;border:1px solid #62707e;border-radius:4px;padding:4px;box-shadow:0 4px 14px #0006}
.fds4 .fds4-menu button{display:block;text-align:left;width:100%;border:0;background:none}.fds4 .fds4-menu button:hover{background:#475769}
.fds4 .fds4-info,.fds4 .fds4-setting-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:0;min-width:0}
/* Explicit grid items, no host .row clearfix pseudo-elements, margins or centering. */
.fds4 .fds4-status-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.35fr);column-gap:12px;row-gap:3px;align-items:center;min-width:0;width:100%;min-height:31px;padding:6px 0;margin:0;border-bottom:1px solid rgba(128,128,128,.19);text-align:left}
.fds4 .fds4-status-row::before,.fds4 .fds4-status-row::after{content:none;display:none}
.fds4 .fds4-status-label,.fds4 .fds4-status-value{display:block;min-width:0;width:auto;margin:0;padding:0;text-align:left;line-height:1.4;white-space:normal;overflow-wrap:anywhere}
.fds4 .fds4-status-value{font-weight:600;font-variant-numeric:tabular-nums}
.fds4 .fds4-group{min-width:0}.fds4 .fds4-group+.fds4-group{border-top:1px solid rgba(128,128,128,.27);margin-top:10px;padding-top:10px}
.fds4 .fds4-field{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);align-items:center;gap:8px;margin:0 0 10px;padding:0;min-height:32px;min-width:0;width:100%;text-align:left;font-weight:normal}
.fds4 .fds4-field-label{display:block;min-width:0;margin:0;padding:0;line-height:1.4;text-align:left;overflow-wrap:anywhere}
.fds4 .fds4-path-field{display:flex;flex-direction:column;align-items:stretch;gap:4px}
.fds4 input,.fds4 select{font:inherit;line-height:1.3;width:100%;min-width:0;height:32px;margin:0;color:inherit;background:rgba(128,128,128,.12);border:1px solid rgba(128,128,128,.44);border-radius:3px;padding:5px 7px;text-align:left}
.fds4 input.fds4-check{width:18px;height:18px;justify-self:start;accent-color:#3883d0;padding:0}
.fds4 select option{background:#303943;color:#f0f2f5}
/* Host themes may suppress the native select indicator. Keep native semantics and
   render our own indicator, without intercepting mouse or keyboard interaction. */
.fds4 .fds4-select-wrap{position:relative;display:block;width:100%;min-width:0;margin:0}
.fds4 select.fds4-mode-select{appearance:none;-webkit-appearance:none;display:block;width:100%;padding-right:30px;background-image:none;cursor:pointer}
.fds4 select.fds4-mode-select:disabled{cursor:default}
.fds4 .fds4-select-arrow{position:absolute;top:50%;right:11px;transform:translateY(-35%);display:block;width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:6px solid currentColor;opacity:.85;pointer-events:none}
.fds4 select.fds4-mode-select:disabled+.fds4-select-arrow{opacity:.4}

.fds4 .fds4-interval-input{display:grid;gap:4px;min-width:0}
.fds4 .fds4-interval-input input{width:100%;min-width:0}
.fds4 .fds4-input-unit,.fds4 .fds4-path{display:flex;gap:8px;align-items:center;min-width:0}
.fds4 .fds4-input-unit input{flex:1 1 0;min-width:0;width:0}
.fds4 .fds4-unit{flex:0 0 2.7em;white-space:nowrap;text-align:left;opacity:.8}
.fds4 .fds4-path button{flex:none}
/* A semantic button with separate real DOM thumb: no native checkbox/pseudo thumb. */
.fds4 button.fds4-toggle{appearance:none;-webkit-appearance:none;position:relative;display:inline-block;justify-self:start;vertical-align:middle;box-sizing:border-box;border:0;border-radius:999px;width:36px;height:20px;min-width:36px;max-width:36px;min-height:20px;max-height:20px;margin:0;padding:0;overflow:hidden;cursor:pointer;background:#6b7280;box-shadow:none;line-height:0;text-align:left}
.fds4 button.fds4-toggle::before,.fds4 button.fds4-toggle::after{content:none;display:none}
.fds4 button.fds4-toggle[aria-checked="true"]{background:#3883d0}
.fds4 button.fds4-toggle[aria-checked="false"]:not(:disabled):hover{background:#818a99}
.fds4 button.fds4-toggle[aria-checked="true"]:not(:disabled):hover{background:#4c91d6}
.fds4 button.fds4-toggle:disabled{opacity:.5;cursor:default}
.fds4 .fds4-toggle-thumb{display:block;position:absolute;left:3px;top:3px;width:14px;height:14px;min-width:14px;max-width:14px;border:0;border-radius:50%;background:#fff;box-shadow:0 1px 2px #0003;margin:0;padding:0;pointer-events:none;transition:transform .12s ease}
.fds4 button.fds4-toggle[aria-checked="true"] .fds4-toggle-thumb{transform:translateX(16px)}
@media(prefers-reduced-motion:reduce){.fds4 .fds4-toggle-thumb{transition:none}}
.fds4 .fds4-footer{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:8px}
.fds4 p{margin:8px 0;font-size:12px;line-height:1.45;overflow-wrap:anywhere;text-align:left}
.fds4 .fds4-alert{border-color:#b85b61}
.fds4 .fds4-backdrop{position:fixed;inset:0;z-index:10000;display:flex;justify-content:center;align-items:center;background:#0008;padding:12px}
.fds4 .fds4-dialog{width:min(100%,470px);max-height:90vh;overflow:auto;border-radius:7px;background:#2d3741;color:#f4f5f6;border:1px solid #687584;padding:18px;box-shadow:0 8px 28px #0008}
.fds4 .fds4-dialog p{font-size:14px;line-height:1.5}.fds4 .fds4-dialog-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}
@container (min-width:851px){
 .fds4 .fds4-info,.fds4 .fds4-setting-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:24px}
 .fds4 .fds4-group+.fds4-group{border-top:0;border-left:1px solid rgba(128,128,128,.27);margin:0;padding:0 0 0 24px}
 .fds4 .fds4-status-wide{grid-template-columns:minmax(0,1fr) minmax(0,3.75fr)}
}
@container (max-width:380px){
 .fds4 .fds4-field:not(.fds4-toggle-field){grid-template-columns:minmax(0,1fr)}
 .fds4 .fds4-status-row{grid-template-columns:minmax(0,.95fr) minmax(0,1.25fr);gap:8px}
 .fds4 .fds4-actions button{padding:5px 7px}
}
`;
