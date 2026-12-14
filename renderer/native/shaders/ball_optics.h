#pragma once
// The smooth, homogeneous ball is a rotationally symmetric two-interface
// lens. Express the entry radius b and axial receiver distance z in radii.
// Delta is the total deflection of a ray from a directional light.
struct BallRay {
    float b,c,sinDelta,cosDelta,slope,transmittance,cosInside;
};
FN BallRay ballRay(float b) {
    constexpr float eta=1.49f;
    float c=sqrtf(fmaxf(0.f,1.f-b*b));
    float t=b/eta, ct=sqrtf(1.f-t*t);
    float sinHalf=b*ct-c*t, cosHalf=c*ct+b*t;
    float reflectance=.5f*(sq((c-eta*ct)/(c+eta*ct))+sq((eta*c-ct)/(eta*c+ct)));
    return {b,c,2.f*sinHalf*cosHalf,1.f-2.f*sq(sinHalf),
        2.f*(1.f/c-1.f/(eta*ct)),sq(1.f-reflectance),ct};
}
FN float ballPlane(BallRay ray,float z){
    return (ray.b-z*ray.sinDelta)/ray.cosDelta;
}
FN float ballJacobian(BallRay r,float z,float radial){
    // b db / |r dr| maps the incident disc to a receiver plane.
    // Divide by cos(delta) to convert to irradiance normal to the ray.
    float slope=1.f-r.slope*(z*r.cosDelta-radial*r.sinDelta);
    return r.b/fmaxf(1.e-12f,fabsf(radial*slope));
}

constexpr float RIM=.9975f;
FN float turningPoint(float z) {
    if(z>=1.49f/(2.f*.49f))return 0.f;
    float lo=0.f,hi=RIM;
    for(int i=0;i<11;i++) {
        float mid=.5f*(lo+hi);
        BallRay r=ballRay(mid);
        if(r.cosDelta-(z-mid*r.sinDelta)*r.slope>0.f)lo=mid;
        else hi=mid;
    }
    return .5f*(lo+hi);
}
// There are up to three solutions. A caustic fold adds a pair of positive
// roots. The inverted branch has a negative signed receiver radius.
FN BallRay solveRay(float z,float radial,float lo,float hi,bool ascending){
    for(int i=0;i<18;i++) {
        float mid=.5f*(lo+hi);
        BallRay r=ballRay(mid);
        if((mid-z*r.sinDelta<radial*r.cosDelta)==ascending)lo=mid;
        else hi=mid;
    }
    return ballRay(.5f*(lo+hi));
}
