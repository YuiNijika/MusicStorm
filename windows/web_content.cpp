#include "web_content.h"

#include <kasumi/commands/ksm_filesystem.h>

#include "app_options.h"

#if !defined(KASUMI_EXTERNAL_WEB) && !defined(KASUMI_DEV_MODE)
#include "web_resources.h"
#endif

namespace musicstorm {

bool PrepareWebContent(HINSTANCE instance, HWND window,
                       const std::optional<std::filesystem::path> &requested_root,
                       WebContent &content, std::wstring &error) {
  (void)instance;
  (void)window;
  (void)requested_root;
  (void)content;
  (void)error;
#if !defined(KASUMI_DEV_MODE)
  const auto executable_dir = ExecutableDirectory();
#if defined(KASUMI_EXTERNAL_WEB)
  content.web_root = requested_root.value_or(executable_dir / L"web");
#else
  if (requested_root) {
    content.web_root = *requested_root;
  }
#endif
  if (!content.web_root.empty() &&
      !std::filesystem::is_regular_file(content.web_root / L"index.html")) {
    error = L"The web root does not contain index.html.";
    return false;
  }
#if !defined(KASUMI_EXTERNAL_WEB)
  if (content.web_root.empty()) {
    content.resource_descriptors = kasumi_app::embedded::Resources();
    content.web_resources = std::make_shared<KSMWin32ResourceProvider>(
        instance, content.resource_descriptors);
  }
#endif
#else
  (void)instance;
  (void)requested_root;
#endif
  return true;
}

std::shared_ptr<KSMFileSystem> CreateApplicationFileSystem(
    const std::filesystem::path &local_data, const WebContent &content) {
#if defined(KASUMI_EXTERNAL_WEB)
  return std::make_shared<KSMFileSystem>(
      local_data / L"data", local_data / L"cache", local_data / L"tmp",
      content.web_root / L"res", content.web_root / L"assets");
#elif defined(KASUMI_DEV_MODE)
  return std::make_shared<KSMFileSystem>(
      local_data / L"data", local_data / L"cache", local_data / L"tmp",
      std::filesystem::path(), std::filesystem::path());
#else
  if (content.web_resources) {
    const auto web_resources = content.web_resources;
    return std::make_shared<KSMFileSystem>(
        local_data / L"data", local_data / L"cache", local_data / L"tmp",
        std::filesystem::path(), std::filesystem::path(),
        [web_resources](bool is_asset, const std::string &path) {
          const std::string prefix = is_asset ? "assets/" : "res/";
          const auto resource = web_resources->Read(prefix + path);
          if (!resource) {
            return std::optional<KSMFileSystem::ReadOnlyResource>();
          }
          return std::optional<KSMFileSystem::ReadOnlyResource>(
              KSMFileSystem::ReadOnlyResource{resource->mime_type,
                                              resource->data});
        },
        [web_resources](bool is_asset, const std::string &path) {
          const std::string prefix = is_asset ? "assets/" : "res/";
          return web_resources->List(prefix + path);
        });
  }
  return std::make_shared<KSMFileSystem>(
      local_data / L"data", local_data / L"cache", local_data / L"tmp",
      content.web_root / L"res", content.web_root / L"assets");
#endif
}

} // namespace musicstorm
