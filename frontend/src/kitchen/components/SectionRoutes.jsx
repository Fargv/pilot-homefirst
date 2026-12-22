import React, { Suspense, useLayoutEffect, useRef, useState } from "react";
import { Routes, useLocation } from "react-router-dom";
import KitchenLayout from "../Layout.jsx";
import PageSkeleton from "./PageSkeleton.jsx";
import WeekPageSkeleton from "./WeekPageSkeleton.jsx";
import { ShoppingPageSkeleton, DishesPageSkeleton, CatalogPageSkeleton } from "./ScreenSkeletons.jsx";

const placeholders = {
  "/kitchen/semana": WeekPageSkeleton,
  "/kitchen/compra": ShoppingPageSkeleton,
  "/kitchen/platos": DishesPageSkeleton,
  "/kitchen/catalogo": CatalogPageSkeleton
};
const bodies = [
  ".kitchen-week-mobile-frame > .kitchen-week-carousel",
  ".kitchen-week-mobile-frame > .planning-context",
  ".kitchen-week-mobile-frame > .kitchen-week-delete-row",
  ".shopping-context", ".shopping-page-shell",
  ".kitchen-dishes-page > :not(.fixed-mobile-header-space,.page-header)",
  ".catalog-page > :not(.fixed-mobile-header-space,.page-header)"
].join(",");
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function animateBodies(entering) {
  return [...document.querySelectorAll(bodies)].filter(el => el.offsetHeight && el.getBoundingClientRect().top < innerHeight)
    .map(el => el.animate(entering
      ? [{ opacity: .12, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }]
      : [{ opacity: getComputedStyle(el).opacity }, { opacity: .12 }],
    { duration: entering ? 200 : 120, easing: "cubic-bezier(.22,.7,.3,1)", fill: entering ? "none" : "forwards" }));
}

export default function SectionRoutes({ children }) {
  const location = useLocation();
  const [presented, setPresented] = useState(location);
  const switching = presented.pathname !== location.pathname && placeholders[presented.pathname] && placeholders[location.pathname] && !reduced();
  const displayed = switching ? presented : location;
  const previous = useRef(null);
  const Skeleton = placeholders[displayed.pathname];

  useLayoutEffect(() => {
    if (!switching) {
      if (presented !== location) setPresented(location);
      return;
    }
    const animations = animateBodies(false);
    const timer = setTimeout(() => setPresented(location), animations.length ? 120 : 0);
    return () => { clearTimeout(timer); animations.forEach(a => a.cancel()); };
  }, [location, presented, switching]);

  useLayoutEffect(() => {
    const wasSection = placeholders[previous.current];
    previous.current = displayed.pathname;
    if (!wasSection || !Skeleton || reduced()) return;
    const animations = animateBodies(true);
    // When the route is waiting for data, give the real content its own entrance.
    const skeleton = document.querySelector(".kitchen-container .kitchen-skeleton-page-header");
    const observer = new MutationObserver(() => {
      if (document.querySelector(".kitchen-container .kitchen-skeleton-page-header")) return;
      observer.disconnect();
      animations.push(...animateBodies(true));
    });
    if (skeleton) observer.observe(document.body, { childList: true, subtree: true });
    return () => { observer.disconnect(); animations.forEach(a => a.cancel()); };
  }, [displayed.pathname, Skeleton]);

  return <Suspense fallback={Skeleton ? <KitchenLayout><Skeleton /></KitchenLayout> : <PageSkeleton />}>
    <Routes location={displayed}>{children}</Routes>
  </Suspense>;
}
