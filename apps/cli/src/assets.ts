// Files Typst loads at run time. The build copies them into `dist/assets`; kept free of imports
// so the build script can read the list directly.
export const TYPST_FILES = {
  wasm: '@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm',
  fonts: [
    '@expo-google-fonts/eb-garamond/400Regular/EBGaramond_400Regular.ttf',
    '@expo-google-fonts/eb-garamond/400Regular_Italic/EBGaramond_400Regular_Italic.ttf',
    '@expo-google-fonts/eb-garamond/600SemiBold/EBGaramond_600SemiBold.ttf',
    '@expo-google-fonts/eb-garamond/600SemiBold_Italic/EBGaramond_600SemiBold_Italic.ttf',
  ],
}
