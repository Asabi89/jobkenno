const fs = require('node:fs');
const path = require('node:path');

const nativewindDirectory = path.dirname(require.resolve('nativewind/package.json'));
const interopDirectory = path.dirname(
  require.resolve('react-native-css-interop/package.json', { paths: [nativewindDirectory] }),
);
const componentsPath = path.join(interopDirectory, 'dist', 'runtime', 'components.js');
const source = fs.readFileSync(componentsPath, 'utf8');

// NativeWind 4 reads the deprecated getter when it registers its primitives.
// Kenno uses expo-image, so the unused registration can be removed safely.
const unusedRegistration = /\(0, api_1\.remapProps\)\(react_native_1\.ImageBackground, \{\r?\n    className: "style",\r?\n    imageClassName: "imageStyle",\r?\n\}\);\r?\n/;
const patched = source.replace(unusedRegistration, '');
if (patched !== source) {
  fs.writeFileSync(componentsPath, patched);
} else if (source.includes('react_native_1.ImageBackground')) {
  throw new Error('NativeWind changed its ImageBackground registration. Review the local compatibility patch.');
}
