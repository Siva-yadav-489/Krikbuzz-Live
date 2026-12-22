import js from "@eslint/js"
import ts from "typescript-eslint"
import hooks from "eslint-plugin-react-hooks"

export default [
  { ignores: ["**/dist/**"] },
  js.configs.recommended,
  ...ts.configs.recommended,
  { ...hooks.configs.flat.recommended, files: ["frontend/**/*.tsx"] },
]
