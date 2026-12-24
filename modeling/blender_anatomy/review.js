/** Additional views for the local review harness. All pixels come from the active WebGL canvas. */
async () => {
  const {renderer:R, camera:C, canvas, petRoot}=app
  const clone=a=>app.tmpVec.clone().fromArray(a)
  const shots={
    front9:{at:[.188,.272,0],span:.161,pitch:7,yaw:1,blink:.033},
    loaf9:{at:[.186,.271,-.003],span:.159,pitch:13,yaw:-24,bank:-4,pose:'sleep',style:'loaf',blink:.135},
    video50:{at:[.185,.286,.002],yaw:-3,pitch:13,bank:-32,span:.188,roll:2.32,pet:.35,blink:.075},
    video53:{at:[.187,.286,.002],yaw:-1,pitch:9,bank:-25,span:.182,roll:2.49,pet:.4,blink:.058},
    crown9:{at:[.179,.281,0],span:.145,pitch:77,yaw:-3,bank:-4,roll:.35,blink:.92},
    sleeve9:{at:[.107,.058,.04],span:.149,pitch:21,yaw:44,bank:-17,bone:15,pose:'stand',near:.075},
    eye9:{at:[.214,.270,.025],span:.035,pitch:6,yaw:16,blink:.065},
    nose9:{at:[.225,.241,0],span:.057,pitch:-3,yaw:2},
    muzzle9:{at:[.225,.241,.008],span:.063,pitch:-4,yaw:39},
    ear9:{at:[.162,.312,.049],span:.074,pitch:13,yaw:30},
    arch9:{at:[.121,.015,.0396],span:.062,pitch:54,yaw:7,bone:16,pose:'stand',near:.048},
    toe9:{at:[.121,.022,.0396],span:.066,pitch:17,yaw:51,bone:16,pose:'stand',near:.055}
  }
  for(const [k,id] of [['fl',16],['fr',19],['hl',22],['hr',25]]){
    const [x,,z]=app.surface.rig[k][3]
    shots['sole_'+k]={at:[x,.008,z],span:.060,pitch:-89.9,yaw:0,bone:id,pose:'stand',sole:true}
  }
  const rad=Math.PI/180
  for(const [name,p] of Object.entries(shots)){
    const bone=p.bone??4
    reset(p)
    app.petIntensity=p.pet||0
    app.reactions.state.attention=.34
    step()
    app.furSystem.update(app.elapsed,app.skeleton.matrices,app.reactions.brushTrail,p.blink||0,0)
    const w=1300,h=1160
    R.setPixelRatio(1);R.setSize(w,h,false)
    C.fov=p.sole?7:14;C.aspect=w/h
    const dist=p.span/(2*Math.tan(.5*C.fov*rad))
    const focus=clone(p.at).applyMatrix4(app.skeleton.matrices[bone]).applyMatrix4(petRoot.matrixWorld)
    const axis=vec=>vec.transformDirection(app.skeleton.matrices[bone]).transformDirection(petRoot.matrixWorld)
    const yaw=p.yaw*rad,el=p.pitch*rad
    const view=axis(clone([Math.cos(yaw)*Math.cos(el),Math.sin(el),Math.sin(yaw)*Math.cos(el)]))
    const up=axis(clone([-Math.cos(yaw)*Math.sin(el),Math.cos(el),-Math.sin(yaw)*Math.sin(el)]))
    C.position.copy(focus).addScaledVector(view,dist)
    C.near=p.sole?.001:Math.max(.002,dist-(p.near||.105))
    C.far=p.sole?dist+.018:dist+.21
    C.up.copy(up);C.lookAt(focus)
    if(p.bank)C.rotateZ(p.bank*rad)
    C.updateProjectionMatrix();C.updateMatrixWorld()
    const hidden=[]
    if(p.sole){
      for(const o of app.scene.children){
        if(o.visible && o!==petRoot && !o.getObjectById(petRoot.id)&&!o.isLight){o.visible=false;hidden.push(o)}
      }
    }
    draw(app.scene,C)
    await save(name,canvas)
    for(const o of hidden)o.visible=true
  }
}
