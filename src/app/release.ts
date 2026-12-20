// Canonical product version. Kept separate from npm's package version.
export const releaseVersion='0.1.0-beta.7.1';
const betaRelease=/^(\d+\.\d+)\.\d+-beta\.(\d+(?:\.\d+)*)$/.exec(releaseVersion);
export const releaseLabel=betaRelease?`v${betaRelease[1]} · Beta ${betaRelease[2]}`:`v${releaseVersion}`;
