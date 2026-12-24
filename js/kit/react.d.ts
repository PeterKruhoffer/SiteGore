import type { ComponentPropsWithoutRef, ElementType, ReactNode } from "react";
import type { Component as Part, SharedItem, Source, View } from "./sitegore";

type As<E extends ElementType, Own> = { as?: E } & Own & Omit<ComponentPropsWithoutRef<E>, keyof Own | "as">;
type Shows = { view: View; source: Source; field: string };

export function Component<E extends ElementType = "div">(props: As<E, { view: View; component: { id: string } }>): ReactNode;
export function Region<E extends ElementType = "div">(
  props: As<E, { view: View; name: string; parent?: { id: string }; children: (component: Part) => ReactNode }>,
): ReactNode;
export function Text<E extends ElementType = "span">(props: As<E, Shows>): ReactNode;
export function RichText<E extends ElementType = "div">(props: As<E, Shows>): ReactNode;
export function Image(props: Shows & Omit<ComponentPropsWithoutRef<"img">, "src" | "srcSet">): ReactNode;
export function File(props: Shows & Omit<ComponentPropsWithoutRef<"a">, "href">): ReactNode;
export function Item<E extends ElementType = "div">(
  props: As<E, { item: SharedItem & { attributes: Record<string, string> } }>,
): ReactNode;
export function Bridge(props: { view: View }): ReactNode;
