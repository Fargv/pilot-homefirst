import React, { useState } from "react";
import { Apple, Beef, Carrot, ChefHat, Croissant, Egg, Fish, IceCreamCone, Milk, Package, Snowflake, Soup, Utensils } from "lucide-react";

const groups = [
  [/carne|pollo|ave|meat|beef|chicken/, Beef],
  [/pescado|marisco|fish|seafood/, Fish],
  [/pasta|noodle|arroz|rice/, Utensils],
  [/verdura|hortaliza|vegetal|vegetable|legumbre/, Carrot],
  [/huevo|egg/, Egg],
  [/sopa|caldo|soup/, Soup],
  [/postre|dessert|dulce/, IceCreamCone],
  [/fruta|fruit/, Apple],
  [/lacteo|leche|dairy|milk/, Milk],
  [/despensa|pantry/, Package],
  [/panaderia|pan\b|bakery|bread/, Croissant],
  [/congelado|frozen/, Snowflake],
];

export default function CategoryThumbnail({ category, item }) {
  const [failedPhoto, setFailedPhoto] = useState("");
  const label = [category?.code, category?.slug, category?.name, typeof category === "string" ? category : ""]
    .filter(Boolean).join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const Icon = groups.find(([pattern]) => pattern.test(label))?.[1] || ChefHat;
  const photo = [item?.photoUrl, item?.imageUrl, item?.image, item?.photo, item?.recipe?.imageUrl]
    .find(value => typeof value === "string" && value.trim());
  return <span className="category-thumbnail" aria-hidden="true">
    {photo && failedPhoto !== photo
      ? <img src={photo} alt="" loading="lazy" onError={() => setFailedPhoto(photo)} />
      : <Icon size={22} strokeWidth={1.7} />}
  </span>;
}
