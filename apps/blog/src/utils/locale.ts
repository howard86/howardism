const ZH_PREFIX = /^\/zh-TW/u;

export function languageHref(
  pathname: string | null,
  translationHref?: string
) {
  if (translationHref) {
    return translationHref;
  }
  if (pathname?.startsWith("/zh-TW")) {
    return pathname.replace(ZH_PREFIX, "") || "/";
  }
  return "/zh-TW/articles";
}

export function languageSwitch(
  pathname: string | null,
  translationHref?: string
) {
  const isChinese = pathname?.startsWith("/zh-TW") ?? false;
  return {
    href: languageHref(pathname, translationHref),
    isChinese,
    targetIsIndex: !(isChinese || translationHref),
  };
}
