// Stand-in for Electron in Node tests: webUtils resolves a File to the
// path the test attached to it.
module.exports = {
  webUtils: { getPathForFile: (file) => file.testPath ?? '' },
};
