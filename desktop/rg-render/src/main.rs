#![windows_subsystem = "windows"]
mod process;
mod engine;
mod style;
mod home;
mod storage;
mod model;
mod jobs;
mod workspace;
use model::*;
use storage::Store;

use std::path::PathBuf;
use gpui_kit::{component::{TitleBar,button::{Button,ButtonVariants},Icon,Sizable}, prelude::*,*};
use engine::{Engine, Cancel, Film};
use style::*;

struct Studio {
    engine: Engine,
    focus: FocusHandle,
    mark: Picture,
    hero: Picture,
    opening: Option<Cancel>,
    source: PathBuf,
    film: Option<Film>,
    error: Option<String>,
    store:Store,
    state:State,
    settings:Settings,
    name:String,
    frame:u32,
    range:Option<(u32,u32)>,
    run:Option<jobs::Run>,
    thumbs:std::collections::BTreeMap<u32,Picture>,
    live:Option<Picture>,
    live_index:u32,
    result:Option<String>,
    gpu:String,
    device_info:String,
    closing:bool,
    serial: u64,
}

impl Studio {
    fn new(store:Store,state:State,window:&mut Window,cx:&mut Context<Self>)->Self{
        let focus=cx.focus_handle();
        focus.focus(window,cx);
        window.set_window_title("RG Render");
        let mut app=Self{
            engine:Engine::locate(),focus,
            mark:picture(include_bytes!(concat!(env!("OUT_DIR"),"/mark.png"))).unwrap(),
            hero:picture(include_bytes!("../assets/bell.jpg")).unwrap(),
            opening:None,source:PathBuf::new(),film:None,error:None,serial:0,
            settings:state.defaults.clone(),state,store,name:String::new(),frame:0,range:None,run:None,
            thumbs:Default::default(),live:None,live_index:0,result:None,gpu:String::new(),device_info:String::new(),closing:false,
        };
        if let Some(path)=std::env::args_os().nth(1){app.open(PathBuf::from(path),window,cx);}
        app
    }
    fn choose(&mut self,window:&mut Window,cx:&mut Context<Self>){
        let ask=cx.prompt_for_paths(PathPromptOptions{files:true,directories:false,multiple:false,prompt:Some("Open RG Film".into())});
        cx.spawn_in(window,async move |this,cx|{
            if let Ok(Ok(Some(paths)))=ask.await {
                if let Some(path)=paths.into_iter().next(){let _=this.update_in(cx,|studio,w,cx|studio.open(path,w,cx));}
            }
        }).detach();
    }
    fn open(&mut self,path:PathBuf,window:&mut Window,cx:&mut Context<Self>){
        if let Some(previous)=self.opening.take(){previous.stop()}
        self.error=None;
        self.serial+=1;
        let serial=self.serial;
        let engine=self.engine.clone();
        let cancel=Cancel::default();
        self.opening=Some(cancel.clone());
        self.focus.focus(window,cx);
        let (tx,rx)=async_channel::bounded(1);
        std::thread::spawn(move || {
            let result=engine.inspect(&path,cancel);
            let _=tx.send_blocking((path,result));
        });
        cx.spawn_in(window,async move |this,cx|{
            if let Ok((path,res))=rx.recv().await{
                let _=this.update_in(cx,|studio,w,cx|{
                    if serial!=studio.serial{return}
                    studio.opening=None;
                    match res{
                        Err(e)=>studio.error=Some(format!("{e:#}")),
                        Ok(film)=>{
                            w.set_window_title(&format!("{} — RG Render",film.name));
                            studio.state.recent.retain(|p|p!=&path);
                            studio.state.recent.insert(0,path.clone());
                            studio.state.recent.truncate(8);
                            studio.source=path;
                            studio.film=Some(film);
                            studio.load_board(w,cx);
                        }
                    }
                    cx.notify()
                });
            }
        }).detach();
        cx.notify();
    }
    fn shortcut(&mut self,event:&KeyDownEvent,window:&mut Window,cx:&mut Context<Self>){
        let k=&event.keystroke;
        if k.modifiers.control && k.key=="o" {self.choose(window,cx)}
        else if k.key=="escape" {self.error=None;cx.notify()}
    }
}
impl Render for Studio{
    fn render(&mut self,window:&mut Window,cx:&mut Context<Self>)->impl IntoElement{
        let bar=TitleBar::new().bg(rgb(BASE)).child(row().gap_2()
            .child(img(self.mark.clone()).size(px(19.)))
            .child(title("RG Render"))
            .when_some(self.film.as_ref(),|el,f|el.child(text(" / ",12.,MUTED)).child(text(f.name.clone(),13.,SOFT).truncate())));
        col().size_full().bg(rgb(BASE)).text_color(rgb(LIGHT)).text_size(px(13.)).font_family("Segoe UI")
            .track_focus(&self.focus)
            .on_drop(cx.listener(|s,paths:&ExternalPaths,w,cx|if let Some(path)=paths.paths().first(){s.open(path.clone(),w,cx)}))
            .on_key_down(cx.listener(Self::shortcut))
            .child(bar)
            .when_some(self.error.clone(),|el,msg|el.child(row().px_4().py_2().bg(rgb(0x482d29)).gap_3()
                .child(ic(I::CircleAlert,17.,RED)).child(text(msg,13.,LIGHT).flex_1())
                .child(tool("dismiss",I::X,"Dismiss").on_click(cx.listener(|s,_,_,cx|{s.error=None;cx.notify()})))))
            .child(if let Some(film)=&self.film{self.workspace(film,cx)}else{self.home(window,cx)})
            .child(line())
            .child(self.status(cx))
    }
}
impl Drop for Studio {
    fn drop(&mut self){
        if let Some(run)=&self.run{run.token.stop();}
        if let Some(open)=&self.opening{open.stop();}
    }
}
fn main(){
    let (store,state)=match Store::acquire(Store::location()){
        Ok(value)=>value,
        Err(e)=>{
            let text:Vec<u16>=format!("{e:#}").encode_utf16().chain([0]).collect();
            let caption:Vec<u16>="RG Render".encode_utf16().chain([0]).collect();
            unsafe {windows_sys::Win32::UI::WindowsAndMessaging::MessageBoxW(std::ptr::null_mut(),text.as_ptr(),caption.as_ptr(),0x30);}
            return
        }
    };
    gpui_kit::application().with_assets(gpui_kit::assets::AllAssets).run(move |cx|{
        gpui_kit::init(cx);
        theme(cx);
        let screen=cx.primary_display().map(|d| d.bounds().size).unwrap_or(size(px(1400.),px(900.)));
        let bounds=Bounds::centered(None,size(px(1360.).min(screen.width*0.92),px(860.).min(screen.height*0.89)),cx);
        let options=WindowOptions{
            window_bounds:Some(WindowBounds::Windowed(bounds)),
            window_min_size:Some(size(px(820.),px(560.))),
            ..TitleBar::window_options()
        };
        cx.on_window_closed(|cx,_|if cx.windows().is_empty(){cx.quit()}).detach();
        gpui_kit::open_window(options,cx,|window,cx|cx.new(|cx|Studio::new(store,state,window,cx))).expect("Open RG Render");
        cx.activate(true);
    });
}
