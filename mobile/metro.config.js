const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);

// Prevent Metro from crawling local export/build folders (avoids metro-file-map OOM on Windows).
config.resolver.blockList = [
  /[/\\]dist-[^/\\]+[/\\].*/,
  /[/\\]web-build[/\\].*/,
  /[/\\]\.expo[/\\].*/,
];

// Leave Windows hosts more memory for the file-map cache and Android tooling.
if (process.platform === 'win32') {
  config.maxWorkers = 1;
}

module.exports = withNativeWind(config, { input: './src/global.css' });
