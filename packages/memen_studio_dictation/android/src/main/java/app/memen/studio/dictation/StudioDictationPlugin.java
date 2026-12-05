package app.memen.studio.dictation;

import io.flutter.embedding.engine.plugins.FlutterPlugin;

/**
 * Android merges this library's declarations into the application manifest.
 * speech_to_text owns the runtime permission prompt and recognition session.
 */
public final class StudioDictationPlugin implements FlutterPlugin {
    @Override
    public void onAttachedToEngine(FlutterPluginBinding binding) {}

    @Override
    public void onDetachedFromEngine(FlutterPluginBinding binding) {}
}
