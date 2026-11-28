use crate::error::AppError;

const SVG: &str = "http://www.w3.org/2000/svg";
const MAX_BYTES: usize = 16 * 1024;

pub(crate) fn validate(svg: &str) -> Result<(), AppError> {
    let invalid =
        || AppError::bad_request("Upload an SVG up to 16 KiB made of static shapes and paths.");
    if svg.len() > MAX_BYTES {
        return Err(invalid());
    }
    let doc = roxmltree::Document::parse(svg).map_err(|_| invalid())?;
    let root = doc.root_element();
    if root.tag_name().name() != "svg" {
        return Err(invalid());
    }

    let mut has_shape = false;
    for node in doc.descendants() {
        if node.is_pi() {
            return Err(invalid());
        }
        if !node.is_element() {
            continue;
        }
        let tag = node.tag_name();
        if tag.namespace() != Some(SVG) {
            return Err(invalid());
        }
        match tag.name() {
            "svg" if node == root => {}
            "g" | "title" | "desc" => {}
            "path" | "rect" | "circle" | "ellipse" | "line" | "polyline" | "polygon" => {
                has_shape = true;
            }
            _ => return Err(invalid()),
        }
        for attr in node.attributes() {
            if attr.namespace().is_some()
                || !matches!(
                    attr.name(),
                    "viewBox"
                        | "preserveAspectRatio"
                        | "version"
                        | "id"
                        | "class"
                        | "width"
                        | "height"
                        | "x"
                        | "y"
                        | "rx"
                        | "ry"
                        | "x1"
                        | "y1"
                        | "x2"
                        | "y2"
                        | "cx"
                        | "cy"
                        | "r"
                        | "d"
                        | "points"
                        | "transform"
                        | "fill"
                        | "fill-rule"
                        | "fill-opacity"
                        | "clip-rule"
                        | "stroke"
                        | "stroke-width"
                        | "stroke-linecap"
                        | "stroke-linejoin"
                        | "stroke-miterlimit"
                        | "stroke-dasharray"
                        | "stroke-dashoffset"
                        | "stroke-opacity"
                        | "opacity"
                        | "vector-effect"
                )
                || (matches!(attr.name(), "fill" | "stroke")
                    && !attr.value().chars().all(|ch| {
                        ch.is_ascii_alphanumeric()
                            || matches!(
                                ch,
                                '#' | '(' | ')' | ',' | '%' | '.' | ' ' | '/' | '+' | '-'
                            )
                    }))
                || (matches!(attr.name(), "fill" | "stroke")
                    && attr.value().to_ascii_lowercase().contains("url"))
            {
                return Err(invalid());
            }
        }
    }
    has_shape.then_some(()).ok_or_else(invalid)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allows_static_shapes_and_rejects_active_content() {
        let wrap = |body: &str| format!(r#"<svg xmlns="{SVG}" viewBox="0 0 24 24">{body}</svg>"#);
        let circle = r##"<circle cx="12" cy="12" r="10" fill="#000"/>"##;
        assert!(validate(&wrap(circle)).is_ok());
        for content in [
            "<script/>",
            "<foreignObject/>",
            r#"<use href="https://example.com/icon.svg#symbol"/>"#,
            r#"<path onclick="alert(1)"/>"#,
            r#"<path style="fill: red"/>"#,
            r#"<path fill="&#117;rl(https://example.com/paint)"/>"#,
        ] {
            assert!(validate(&wrap(&format!("{circle}{content}"))).is_err());
        }
        assert!(
            validate(&format!(
                r#"<?xml-stylesheet href="remote.css"?>{}"#,
                wrap(circle)
            ))
            .is_err()
        );
        assert!(validate(&wrap(&circle.repeat(500))).is_err());
    }
}
