// The canonical, indexed GitHub Pages export (www.howard86.com).
export const isPagesExport = process.env.DEPLOY_TARGET === "pages";
export const isStaticExport = isPagesExport;
