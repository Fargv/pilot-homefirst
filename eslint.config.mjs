import globals from "globals";
export default [
  {
    files: ["frontend/src/**/*.{js,jsx}", "backend/src/**/*.js"],
    linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
    languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } }, globals: { ...globals.browser, ...globals.node } },
    rules: { "no-undef": "error", "no-dupe-keys": "error", "no-unreachable": "error", "no-duplicate-case": "error", "no-func-assign":"error" }
  }
];
