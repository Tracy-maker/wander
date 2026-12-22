import {PublicArtworkSvg} from "../PublicArtwork";
// One shared modern Pip artwork, inside the existing square SVG layout so every
// launcher, panel, trip control and service notice keeps its current dimensions.
export default function PipMascot(){return <svg viewBox="0 0 100 100" width="60" height="60" aria-hidden="true" focusable="false"><PublicArtworkSvg src="/guide/pip-storybook-blue.webp" width="100" height="100" preserveAspectRatio="xMidYMid meet"/></svg>;}
