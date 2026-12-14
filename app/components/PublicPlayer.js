export default function PublicPlayer({src,title}){
 return <iframe title={title} src={src} loading="lazy" allowFullScreen allow="fullscreen; picture-in-picture"
  style={{display:'block',width:'100%',aspectRatio:'16 / 9',height:'auto',border:0}}/>;
}
