"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => undefined;
const getBody = () => document.body;
const getServerContainer = () => null;

export function usePopupContainer(
  container?: DocumentFragment | Element | null
) {
  const body = useSyncExternalStore(subscribe, getBody, getServerContainer);
  return container === undefined ? body : container;
}
