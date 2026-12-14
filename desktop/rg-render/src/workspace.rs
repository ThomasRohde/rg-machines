use super::*;
use gpui_kit::component::Disableable;

pub fn select(id:&'static str,label:&'static str,selected:bool)->Button{
    Button::new(id).label(label).small().flex_1().h(px(30.))
        .when(selected,|s|s.secondary().text_color(rgb(GOLD)).bg(rgb(0x484035)))
        .when(!selected,|s|s.ghost().text_color(rgb(SOFT)))
}
fn group()->Div{row().rounded(px(6.)).p(px(3.)).bg(rgb(INK)).gap(px(2.)).flex_shrink_0()}
pub fn field(key:&str,value:impl Into<SharedString>)->Div{
    row().justify_between().gap_3().child(text(key.to_owned(),13.,SOFT)).child(text(value,13.,LIGHT).truncate())
}
pub fn timecode(index:u32,rate:u32)->String{
    format!("{:02}:{:02}:{:02}",index/rate/60,index/rate%60,index%rate)
}
impl Studio{
    pub fn status(&self,cx:&Context<Self>)->Div{
        let mut row1=row().h(px(37.)).bg(rgb(BASE)).px_3().gap_2().flex_shrink_0();
        if let (Some(job),Some(run))=(self.active_job(),&self.run){
            let ratio=job.ready as f32/job.total() as f32;
            row1=row1.child(dot(GOLD)).child(title(format!("{:?}",job.stage)))
                .child(text(job.kind.label(),12.,SOFT))
                .child(div().rounded_full().bg(rgb(LINE)).w(px(100.)).h(px(4.)).child(div().h_full().rounded_full().bg(rgb(GOLD)).w(relative(ratio))))
                .child(mono(format!("{} / {}",job.ready,job.total()),12.,LIGHT))
                .when_some(run.eta.filter(|_|job.stage==Stage::Rendering),|el,eta|el.child(text(format!("~{} left",clock(eta)),12.,SOFT)))
                .child(Button::new("cancel").small().ghost().icon(Icon::new(I::Square)).label(if run.token.stopped(){"Stopping"}else{"Cancel"})
                    .disabled(run.token.stopped()).on_click(cx.listener(|s,_,_,cx|{if let Some(r)=&s.run{r.token.stop()}cx.notify()})))
                .child(gap())
                .when_some(run.busy,|el,(load,used,total)|el.child(mono(format!("{load}%   {:.1} / {:.1} GB",used as f64/1024.,total as f64/1024.),12.,SOFT)));
        }else{
            let last=self.state.jobs.iter().rev().find(|j|!j.kind.cached());
            row1=row1.child(dot(if self.opening.is_some(){GOLD}else if last.is_some(){MINT}else{MUTED}))
                .child(text(if self.opening.is_some(){"Checking film…".to_owned()}else if let Some(job)=last{format!("{}  ·  {:?}",job.film.name,job.stage)}else{"Local workspace".into()},12.,SOFT).truncate())
                .child(gap());
        }
        row1.child(text(if self.gpu.is_empty(){"RG Render   1.0".to_owned()}else{self.gpu.replace("NVIDIA GeForce ","").replace(" Laptop GPU","")},12.,MUTED).truncate())
    }
    pub fn workspace(&self,film:&Film,cx:&Context<Self>)->Div{
        let s=&self.settings;
        let secs=self.frame as f64/s.fps as f64;
        let chosen=self.thumbs.range(..=(secs*THUMB_RATE as f64).floor() as u32).next_back().or_else(||self.thumbs.first_key_value());
        let pic=self.live.as_ref().or_else(||chosen.map(|(_,p)|p));
        let action=self.active_job().filter(|j| j.kind!=Kind::Board && j.film.digest==film.digest);
        let source=if self.live.is_none(){"Filmstrip"}else if action.is_some(){"Rendering"}else{"Rendered frame"};
        let tools=row().h(px(45.)).px_3().gap_2().flex_shrink_0().bg(rgb(PANEL))
            .child(tool("home",I::House,"Welcome").on_click(cx.listener(|s,_,w,cx|{s.film=None;w.set_window_title("RG Render");cx.notify()})))
            .child(Button::new("open").small().ghost().label("Open film").icon(Icon::new(I::FolderOpen)).on_click(cx.listener(|s,_,w,cx|s.choose(w,cx))))
            .child(gap())
            .child(text(format!("{} Hz motion    ·    {} shots    ·    {}×    ·    {}",film.motion,film.shots.len(),film.speed,if film.audio{"Stereo"}else{"Silent"}),13.,SOFT))
            .child(gap())
            .child(Button::new("preview").small().secondary().label("Generate preview").icon(Icon::new(I::Play)).on_click(cx.listener(|s,_,w,cx|s.queue(Kind::Preview,w,cx))))
            .child(tool("inspector",I::PanelRight,"Render inspector").on_click(cx.listener(|s,_,_,cx|{s.state.hide_inspector=!s.state.hide_inspector;s.save();cx.notify()})));
        let canvas=div().flex_1().min_h_0().min_w_0().relative().flex().items_center().justify_center().overflow_hidden().bg(rgb(0x101112))
            .when_some(pic,|el,p|el.child(img(p.clone()).absolute().size_full().object_fit(ObjectFit::Contain)))
            .when(pic.is_none(),|el|el.child(text(if self.error.is_some(){"Preview unavailable"}else{"Preparing first frame…"},14.,SOFT)));
        let transport=row().bg(rgb(PANEL)).gap_3().h(px(42.)).px_4().flex_shrink_0()
            .child(text(source,12.,GOLD))
            .child(text(film.shot(secs).to_owned(),13.,LIGHT))
            .child(gap())
            .child(mono(timecode(self.frame,s.fps),14.,LIGHT))
            .child(mono(format!("/  {}",timecode(film.count(s.fps),s.fps)),13.,MUTED))
            .child(gap())
            .child(mono(format!("{} fps",s.fps),12.,SOFT));
        let strip=row().px_3().py_3().flex_shrink_0().gap(px(3.)).bg(rgb(BASE))
            .children(board_indices(film).iter().copied().map(|index|{
                let active=chosen.is_some_and(|(i,_)|*i==index)&&self.live.is_none();
                div().id(("cell",index as usize)).cursor_pointer().flex_1().min_w_0().h(px(58.)).overflow_hidden()
                    .bg(rgb(RAISED)).rounded(px(3.)).border_2().border_color(rgb(if active{GOLD}else{BASE}))
                    .hover(|s|s.border_color(rgb(SOFT)))
                    .when_some(self.thumbs.get(&index),|el,p|el.child(img(p.clone()).size_full().object_fit(ObjectFit::Cover)))
                    .on_click(cx.listener(move|studio,_,w,cx|{
                        if let Some(p)=studio.live.take(){cx.drop_image(p,Some(w))}
                        studio.frame=index*studio.settings.fps/THUMB_RATE;
                        cx.notify()
                    }))
            }));
        col().flex_1().child(tools).child(line()).child(row().flex_1().min_h_0().items_stretch()
            .child(col().flex_1().min_w_0().child(canvas).child(transport).child(strip))
            .when(!self.state.hide_inspector,|el|el.child(self.inspector(film,cx))))
    }
    fn inspector(&self,film:&Film,cx:&Context<Self>)->Div{
        let s=&self.settings;
        let total=self.range.map_or(film.count(s.fps),|(a,b)|b-a+1);
        let (temp,output)=s.size(total,false);
        let rush=self.active_job().is_some_and(|j|j.kind!=Kind::Board);
        let options=col().id("options").flex_1().overflow_y_scroll().p_4().gap_3()
            .child(title("Quality"))
            .child(group()
                .child(select("production","Production",s.quality==Quality::Production).on_click(cx.listener(|s,_,_,cx|{s.settings.quality=Quality::Production;cx.notify()})))
                .child(select("cinematic","Cinematic",s.quality==Quality::Cinematic).on_click(cx.listener(|s,_,_,cx|{s.settings.quality=Quality::Cinematic;cx.notify()}))))
            .child(title("Resolution"))
            .child(group().children([(960,"Quick"),(1920,"1080p"),(3840,"4K UHD")].into_iter().map(|(width,label)|{
                select(label,label,s.width==width).on_click(cx.listener(move|s,_,_,cx|{s.settings.width=width;cx.notify()}))
            })))
            .child(field("Image size",format!("{} × {}",s.width,s.width*9/16)))
            .child(field("Frame rate",format!("{} fps",s.fps)))
            .child(field("Duration",format!("{}  ·  {} frames",clock(film.seconds()),total)))
            .child(line()).child(title("Output"))
            .child(row().gap_2().child(ic(I::Folder,16.,SOFT)).child(text(self.state.destination.to_string_lossy().to_string(),12.,SOFT).truncate()))
            .child(title(format!("{}.mp4",self.name)).truncate())
            .child(field("Keep",s.retain.label()))
            .child(field("Temporary",size_text(temp)))
            .child(field("Estimated movie",size_text(output)))
            .children(film.warnings.iter().map(|msg|text(msg.clone(),12.,GOLD)));
        col().w(px(self.state.inspector)).flex_shrink_0().bg(rgb(PANEL)).border_l_1().border_color(rgb(LINE))
            .child(row().h(px(46.)).flex_shrink_0().px_4().gap_2().child(ic(I::SlidersHorizontal,16.,GOLD)).child(title("Render settings")).child(gap()).child(mono("OPTIX",11.,MUTED)))
            .child(line()).child(options).child(line())
            .child(col().p_4().gap_2().flex_shrink_0()
                .child(Button::new("still").w_full().h(px(33.)).secondary().label("Render frame").icon(Icon::new(I::Camera))
                    .on_click(cx.listener(|s,_,w,cx|s.queue(Kind::Still,w,cx))))
                .child(Button::new("render").w_full().h(px(40.)).primary().icon(Icon::new(I::Clapperboard)).label(if rush{"Add to queue"}else{"Render film"})
                    .on_click(cx.listener(|s,_,w,cx|s.queue(Kind::Movie,w,cx)))))
    }
}
