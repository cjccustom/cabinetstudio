#!/bin/sh
# Xcode Cloud: after cloning, make the Xcode project from project.yml (it isn't checked in), with
# Xcode Cloud's build number so every TestFlight build counts up.
set -e
brew install xcodegen
cd "$CI_PRIMARY_REPOSITORY_PATH/ios"
if [ -n "$CI_BUILD_NUMBER" ]; then
  sed -i '' "s/CURRENT_PROJECT_VERSION: \"[0-9]*\"/CURRENT_PROJECT_VERSION: \"$CI_BUILD_NUMBER\"/" project.yml
fi
xcodegen
