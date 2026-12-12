import type {MaterialEngine} from './engine.js';
export interface InspectorGeometry {
  x:number|null;y:number|null;width:number|null;height:number|null;
  radius:number|null;rotation:number|null;group:number|string|null;
  workActivity:number|null;vertices:[number|null,number|null][]|null;
}
export interface InspectorSurface {
  id:string|null;
  kind:string;
  drawn:boolean;
  anchor:InspectorGeometry|null;
  optical:InspectorGeometry|null;
  hit:Pick<InspectorGeometry,'x'|'y'|'width'|'height'>|null;
}
export interface InspectorSnapshot {
  schema:'gravity-field.inspector/v1';
  coordinates:{optical:string;hit:string};
  performance:Record<string,string|number|boolean|null>;
  parameters:{
    material:string|null;theme:string|null;
    values:Record<string,unknown>;opticalPhysics:Record<string,unknown>;fusion:Record<string,unknown>;
  };
  surfaces:InspectorSurface[];
}
export function readGravityInspector(engine:MaterialEngine):InspectorSnapshot;
export function mountGravityInspector(root:HTMLElement,options:{
  engine:MaterialEngine;accessibleLabel?:string;live?:boolean;
}):{select(id:string):void;refresh():void;exportJSON():string;destroy():void};
