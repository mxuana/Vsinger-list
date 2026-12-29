export const STYLE_DOT_COLOR: Record<string, string> = {
  温柔抒情: '#7B9CE8',
  流行: '#6388C4',
  流行热歌: '#F28BA8',
  古风: '#4BAFA0',
  古风国风: '#4BAFA0',
  古风戏腔: '#4BAFA0',
  民谣: '#D99B58',
  民谣故事: '#E5A45C',
  日系: '#A688E8',
  '日系 ACG': '#A688E8',
  '动漫 ACG': '#9682DE',
  游戏: '#528BC9',
  V家: '#63B5C9',
  童年回忆: '#E3A468',
  欧美英文: '#5AAED8',
  红歌经典: '#E06D6D',
  空灵治愈: '#84B8E8',
  粤语经典: '#C9846B',
  'Emo的歌': '#8C8EDB',
  甜甜的歌: '#EC86A8',
  晚安必点: '#7A9ED9',
  热门歌单: '#E59A62',
  'R&B': '#9B7BD8',
  整活: '#E88B5A',
  原创曲: '#52A8B8',
};

export function getStyleDotColor(style: string, fallback: string): string {
  return STYLE_DOT_COLOR[style] || fallback;
}
