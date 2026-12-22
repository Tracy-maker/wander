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
  blocklist: ['container','!container','visible','!visible','collapse','static','!fixed','sticky','isolate','inline','table','transform','!transform','resize','appearance-none','filter','!filter','blur','transition','!block','[out:json]','[timeout:15]','[a-zA-Z0-9:_-]'],
  theme: {
    extend: {
      fontSize: {
        base: ["20px", "1.5"],
      },
    },
  },
} satisfies Config;
