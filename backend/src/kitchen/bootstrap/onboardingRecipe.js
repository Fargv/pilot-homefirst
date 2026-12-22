export const onboardingRecipe = {
  servings: 4,
  prepMinutes: 15,
  cookMinutes: 50,
  ingredients: [
    { name: "Muslos de pollo", quantity: { amount: 4, unit: "unidad", scalable: true, originalText: "4 unidades" } },
    { name: "Patata", quantity: { amount: 2, unit: "unidad", scalable: true, originalText: "2 unidades" } },
    { name: "Cebolla", quantity: { amount: 1, unit: "unidad", scalable: true, originalText: "1 unidad" } },
    { name: "Ajo", quantity: { amount: 2, unit: "diente", scalable: true, originalText: "2 dientes" } },
    { name: "Aceite de oliva", quantity: { amount: 2, unit: "cucharada", scalable: true, originalText: "2 cucharadas" } },
    { name: "Romero", quantity: { amount: 1, unit: "rama", scalable: false, originalText: "1 rama" } }
  ],
  steps: [
    {
      order: 1,
      title: "Prepara la bandeja",
      text: "Precalienta el horno a 200 ºC. Pela y corta las patatas en rodajas y la cebolla en gajos; extiéndelas en la bandeja.",
      hasTimer: false,
      durationSeconds: null,
      timerLabel: null,
      ingredientRefs: [{ name: "Patata" }, { name: "Cebolla" }]
    },
    {
      order: 2,
      title: "Adereza el pollo",
      text: "Salpimenta los muslos, colócalos sobre la bandeja y añade el ajo, el romero y un chorro de aceite de oliva.",
      hasTimer: false,
      durationSeconds: null,
      timerLabel: null,
      ingredientRefs: [
        { name: "Muslos de pollo" }, { name: "Ajo" },
        { name: "Romero" }, { name: "Aceite de oliva" }
      ]
    },
    {
      order: 3,
      title: "Hornea",
      text: "Hornea a 200 ºC hasta que el pollo esté dorado y las patatas tiernas.",
      hasTimer: true,
      durationSeconds: 2700,
      timerLabel: "Horneado 45 min",
      ingredientRefs: [{ name: "Muslos de pollo" }]
    },
    {
      order: 4,
      title: "Reposa y sirve",
      text: "Saca la bandeja, deja reposar unos minutos y sirve caliente.",
      hasTimer: true,
      durationSeconds: 300,
      timerLabel: "Reposo 5 min",
      ingredientRefs: []
    }
  ]
};
