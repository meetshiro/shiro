# Book trailer

An example plugin with a script, an HTML panel, `ai` and `media`. Cmd+K › Make a book trailer
opens its view under the project:

1. **Write the shot list**: the script asks your Analyze model for five shots from the outline.
2. **Make the image** for each shot, with your image model.
3. **Make the clip** from each image, with your video provider.
4. **Play the trailer**: the clips one after the other.

The view is an HTML page (`panel/trailer.html`) in a sandboxed frame. It cannot reach the network:
it calls the plugin's tools (`state`, `shots`, `frame`, `clip`) over the MCP Apps protocol, and
Shiro hands it the images and clips it made. The same tools are offered to the chat.

Permissions: `read`, `ai`, `media`, `storage`, `ui`.
