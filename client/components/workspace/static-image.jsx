// The standalone workspace is also served by Express in its compatibility runner.
export function getImageProps(props) {
  return {props};
}

export default function StaticImage({ src, alt, loading = 'lazy', unoptimized, ...props }) {
  return <img {...props} src={src} alt={alt} loading={loading}/>;
}
