import type {Config} from 'tailwindcss';

export default {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx}",
    "./components/**/*.{js,ts,jsx,tsx}",
    // Or if using `src` directory:
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  // Tailwind's lexical scanner also reads boolean negation, JS methods and
  // regex/query text. These tokens are not class names in any rendered view.
  blocklist: ['container','!container','visible','!visible','collapse','static','!fixed','sticky','isolate','inline','table','transform','!transform','resize','appearance-none','filter','!filter','blur','transition','!block','[out:json]','[timeout:15]','[a-zA-Z0-9:_-]', 'fixed', 'absolute', 'relative', 'm-2', 'flex', 'grid', 'inline-grid', 'hidden', 'h-12', '!resize', 'rounded', 'uppercase'],
  // WanderWhiz uses its own CSS for these effects. None of the generated
  // Tailwind utilities for these groups are rendered; avoid their unused
  // universal --tw-* defaults in the public stylesheet.
  corePlugins: {
    borderSpacing: false,
    transform: false,
    touchAction: false,
    scrollSnapType: false,
    gradientColorStops: false,
    boxShadow: false,
    ringWidth: false,
    filter: false,
    backdropFilter: false,
  },
  theme: {
    extend: {
      fontSize: {
        base: ["20px", "1.5"],
      },
    },
  },
} satisfies Config;
